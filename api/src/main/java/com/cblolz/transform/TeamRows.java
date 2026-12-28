package com.cblolz.transform;

import static com.cblolz.transform.Values.blankToNull;
import static com.cblolz.transform.Values.lower;
import static com.cblolz.transform.Values.utcTime;

import com.cblolz.transform.Tables.Teams;
import java.text.Normalizer;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** The {@code teams} rows, and who a team name in any other table is. */
final class TeamRows {

  final List<Row> rows = new ArrayList<>();
  private final List<Map<String, String>> renames;
  private final Map<String, Integer> teamIds = new HashMap<>();
  private final List<Organizations.Team> teamsInData = new ArrayList<>();
  private final Map<String, String> organizations = new HashMap<>();
  private final Map<String, String> teamPageByName = new HashMap<>();
  private final List<TeamNames.Team> teamNames = new ArrayList<>();

  /**
   * One team per name it played under, as the scoreboards spell it: Leaguepedia moves a team's page
   * when it renames, so "Netshoes Miners" (2022) redirects to the page "Miners". The page (through
   * TeamRedirects) gives the infobox; renames and shared pages give the club.
   */
  TeamRows(RawSnapshot raw, List<TransformProperties.Organization> overrides) {
    renames = raw.cargo("team_renames");
    Map<String, Map<String, String>> infoByPage = new HashMap<>();
    for (Map<String, String> row : raw.cargo("teams")) {
      infoByPage.putIfAbsent(lower(row.get("OverviewPage")), row);
    }
    Map<String, String> pageByName = new HashMap<>();
    for (Map<String, String> row : raw.cargo("team_redirects")) {
      pageByName.putIfAbsent(lower(row.get("AllName")), row.get("Page"));
    }
    teamPageByName.putAll(pageByName);
    Map<String, String> spellingByName = new TreeMap<>();
    Map<String, LocalDateTime> lastPlayed = new HashMap<>();
    for (Map<String, String> game : raw.cargo("scoreboard_games")) {
      LocalDateTime start = utcTime(game.get("DateTimeUTC"));
      for (String side : List.of("Team1", "Team2")) {
        String name = game.get(side);
        // Two spellings of one name (case only): the first in alphabetical order, every run.
        spellingByName.merge(lower(name), name, (a, b) -> a.compareTo(b) <= 0 ? a : b);
        lastPlayed.merge(lower(name), start, (a, b) -> a.isAfter(b) ? a : b);
      }
    }
    Map<String, Map<String, String>> infoByName = new HashMap<>();
    for (String name : spellingByName.values()) {
      String page = pageByName.getOrDefault(lower(name), name);
      Map<String, String> info = infoByPage.get(lower(page));
      if (info == null) {
        throw new IllegalStateException(
            "No Leaguepedia team page for '%s' (redirects to '%s')".formatted(name, page));
      }
      infoByName.put(name, info);
      teamsInData.add(
          new Organizations.Team(name, info.get("OverviewPage"), lastPlayed.get(lower(name))));
    }
    organizations.putAll(Organizations.resolve(teamsInData, renames, overrides));
    int id = 1;
    for (String name : spellingByName.values()) {
      Map<String, String> info = infoByName.get(name);
      Row team = Teams.TABLE.row();
      team.set(Teams.ID, id);
      team.set(Teams.NAME, name);
      // The infobox's short name is the current name's: an older name gets none.
      team.set(
          Teams.SHORT_NAME,
          lower(info.get("Name")).equals(lower(name)) ? blankToNull(info.get("Short")) : null);
      team.set(Teams.COUNTRY, blankToNull(info.get("Location")));
      team.set(Teams.ORGANIZATION, organizations.get(name));
      team.set(Teams.ALL_NAMES, allNames(name, organizations.get(name)));
      team.set(Teams.LEAGUEPEDIA_PAGE, info.get("OverviewPage"));
      rows.add(team);
      teamIds.put(lower(name), id);
      teamNames.add(
          new TeamNames.Team(id, name, info.get("OverviewPage"), blankToNull(info.get("Short"))));
      id++;
    }
  }

  int id(String name, String context) {
    Integer id = teamIds.get(lower(name));
    if (id == null) {
      throw new IllegalStateException("Unknown team '%s' in %s".formatted(name, context));
    }
    return id;
  }

  /** Finds the team a results or awards row names. */
  TeamNames names() {
    return new TeamNames(teamNames, teamPageByName);
  }

  /** Every team name in {@code tenures}, with the club it belongs to. */
  Map<String, String> clubs(List<Map<String, String>> tenures, TeamNames names) {
    Map<String, String> others = new TreeMap<>();
    for (Map<String, String> tenure : tenures) {
      String team = blankToNull(tenure.get("Team"));
      if (team != null) {
        others.put(team, names.page(team));
      }
    }
    Map<String, String> clubs =
        new HashMap<>(Organizations.others(teamsInData, organizations, renames, others));
    // A name that played in the data keeps its club, override included.
    for (String team : others.keySet()) {
      Integer id = teamIds.get(lower(team));
      if (id != null) {
        clubs.put(team, rows.get(id - 1).get(Teams.ORGANIZATION));
      }
    }
    return clubs;
  }

  /**
   * What a question may call a team: its name then and its club's name now, so "Vorax" and
   * "Liberty" both find the games of Vorax. Already in lower-case letters and digits, like the
   * texts the prompt asks for: the model compares it with a plain LIKE. The "Ø" is there as "o" and
   * left out ("los ls"), the two ways a question may be read.
   */
  static String allNames(String name, String organization) {
    return Stream.of(name, organization)
        .map(Values::lower)
        .flatMap(text -> Stream.of(text.replace('ø', 'o'), text))
        .map(text -> Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("[^a-z0-9]", ""))
        .distinct()
        .collect(Collectors.joining(" "));
  }
}
