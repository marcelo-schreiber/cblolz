package com.cblolz.transform;

import static com.cblolz.transform.Values.blankToNull;
import static com.cblolz.transform.Values.lower;
import static com.cblolz.transform.Values.utcTime;

import com.cblolz.transform.Tables.Teams;
import java.text.Normalizer;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** The {@code teams} rows, and who a team name in any other table is. */
final class TeamRows {

  /** A TeamRedirects name that is a team's code, like "VKS". */
  private static final Pattern TEAM_CODE = Pattern.compile("[A-Z0-9]{2,5}");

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
  TeamRows(
      RawSnapshot raw,
      List<TransformProperties.Organization> overrides,
      List<TransformProperties.TeamNicknames> teamNicknames) {
    renames = raw.cargo("team_renames");
    Map<String, Map<String, String>> infoByPage = new HashMap<>();
    for (Map<String, String> row : raw.cargo("teams")) {
      infoByPage.putIfAbsent(lower(row.get("OverviewPage")), row);
    }
    Map<String, String> pageByName = new HashMap<>();
    Map<String, List<String>> codesByPage = new HashMap<>();
    for (Map<String, String> row : raw.cargo("team_redirects")) {
      pageByName.putIfAbsent(lower(row.get("AllName")), row.get("Page"));
      // Only codes: a longer redirect is another name of the club, from another period.
      if (TEAM_CODE.matcher(row.get("AllName")).matches()) {
        codesByPage
            .computeIfAbsent(lower(row.get("Page")), page -> new ArrayList<>())
            .add(row.get("AllName"));
      }
    }
    Map<String, List<String>> nicknames = new HashMap<>();
    teamNicknames.forEach(team -> nicknames.put(lower(team.team()), team.nicknames()));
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
      String club = organizations.get(name);
      List<String> names = new ArrayList<>(List.of(name, club));
      for (Map<String, String> page : Arrays.asList(info, infoByName.get(club))) {
        if (page != null) { // An overridden organization may be no team's name.
          names.add(Objects.requireNonNullElse(page.get("Short"), ""));
          names.addAll(codesByPage.getOrDefault(lower(page.get("OverviewPage")), List.of()));
        }
      }
      names.addAll(nicknames.getOrDefault(lower(name), List.of()));
      team.set(Teams.ALL_NAMES, allNames(names));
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
   * What a question may call a team: its name then, its club's name now, so "Vorax" and "Liberty"
   * both find the games of Vorax, their short names ("vks") and what fans call it. Already in
   * lower-case letters and digits, like the texts the prompt asks for: the model compares it with a
   * plain LIKE. The "Ø" is there as "o" and left out ("los ls"), the two ways a question may be
   * read, and a name with accents is there with them too: the model sometimes keeps them.
   */
  static String allNames(List<String> names) {
    return names.stream()
        .map(Values::lower)
        .flatMap(text ->
            Stream.of(
                plainLetters(text.replace('ø', 'o')),
                plainLetters(text),
                Normalizer.normalize(text, Normalizer.Form.NFC).replaceAll("[^\\p{L}0-9]", "")))
        .filter(text -> !text.isEmpty())
        .distinct()
        .collect(Collectors.joining(" "));
  }

  private static String plainLetters(String text) {
    return Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("[^a-z0-9]", "");
  }
}
