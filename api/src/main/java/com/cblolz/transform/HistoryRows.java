package com.cblolz.transform;

import com.cblolz.transform.Tables.Awards;
import com.cblolz.transform.Tables.PlayerTeams;
import com.cblolz.transform.Tables.TournamentResults;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The rows that do not come from a game: final placings, individual awards and each player's stints
 * at teams.
 */
final class HistoryRows {

  private static final Logger log = LoggerFactory.getLogger(HistoryRows.class);

  static final String PLAYOFFS = "playoffs";
  static final String REGULAR_SEASON = "regular_season";
  static final String PROMOTION = "promotion";

  /**
   * A new stint at a team that starts this soon after the last one ended is the same stint: a
   * renewal, or the weeks between seasons.
   */
  static final int SAME_STINT_DAYS = 45;

  private static final Pattern RANKED_AWARD =
      Pattern.compile("(\\d)(?:st|nd|rd|th) (All.Pro Team)");

  private HistoryRows() {}

  /** A tournament page that has games in the data. */
  record Tournament(
      String name,
      int year,
      String competition,
      Integer split,
      boolean playoffs,
      Set<Integer> teams) {

    /** This tournament with another of its games: more teams, and playoffs if either has them. */
    Tournament with(Tournament game) {
      Set<Integer> all = new HashSet<>(teams);
      all.addAll(game.teams);
      return new Tournament(name, year, competition, split, playoffs || game.playoffs, all);
    }

    String phase() {
      if (TournamentPages.PROMOTION.equals(competition)) {
        return PROMOTION;
      }
      return playoffs ? PLAYOFFS : REGULAR_SEASON;
    }
  }

  /** A player in the database. */
  record Player(int id, String nickname) {}

  /**
   * The final standings. A title is first place on a page that has playoffs games: a page with only
   * the regular season names its leader, not a champion.
   */
  static List<Row> results(
      List<Map<String, String>> results, Map<String, Tournament> tournaments, TeamNames teamNames) {
    List<Row> rows = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    Set<String> withChampion = new HashSet<>();
    for (Map<String, String> result : results) {
      Tournament tournament = tournaments.get(result.get("OverviewPage"));
      String name = blankToNull(result.get("Team"));
      if (tournament == null || name == null) {
        continue;
      }
      Integer team = teamNames.find(name, tournament.teams());
      if (team == null) {
        throw new IllegalStateException(
            "TournamentResults of %s names '%s', a team that played no game there"
                .formatted(tournament.name(), name));
      }
      if (!seen.add(tournament.name() + "\n" + team)) {
        throw new IllegalStateException(
            "TournamentResults of %s lists '%s' twice".formatted(tournament.name(), name));
      }
      String number = blankToNull(result.get("PlaceNumber"));
      Integer place = number == null ? null : Integer.valueOf(number);
      String phase = tournament.phase();
      boolean champion = PLAYOFFS.equals(phase) && Integer.valueOf(1).equals(place);
      if (champion && !withChampion.add(tournament.name())) {
        throw new IllegalStateException(tournament.name() + " has two champions");
      }
      Row row = TournamentResults.TABLE.row();
      row.set(TournamentResults.TOURNAMENT, tournament.name());
      row.set(TournamentResults.YEAR, tournament.year());
      row.set(TournamentResults.COMPETITION, tournament.competition());
      row.set(TournamentResults.SPLIT, TournamentPages.splitOfPlacings(result.get("OverviewPage")));
      row.set(TournamentResults.PHASE, phase);
      row.set(TournamentResults.TEAM_ID, team);
      row.set(TournamentResults.PLACE, place);
      row.set(TournamentResults.CHAMPION, champion);
      row.set(
          TournamentResults.QUALIFIED,
          PROMOTION.equals(phase) ? "1".equals(result.get("Qualified")) : null);
      rows.add(row);
    }
    tournaments.values().stream()
        .filter(t -> PLAYOFFS.equals(t.phase()) && !withChampion.contains(t.name()))
        .map(Tournament::name)
        .sorted()
        .forEach(t -> log.info("{} has no champion yet in TournamentResults", t));
    return rows;
  }

  /** Who a player played for in a tournament. */
  record Played(String tournament, int playerId) {}

  /**
   * @param playersByName lower-case player page or scoreboard link to the player
   * @param teamOfPlayer the team each player played for in each tournament: awards abbreviate team
   *     names freely ("REDC"), so the games say it better
   */
  static List<Row> awards(
      List<Map<String, String>> awards,
      Map<String, Tournament> tournaments,
      TeamNames teamNames,
      Map<String, Player> playersByName,
      Map<Played, Integer> teamOfPlayer) {
    Map<String, Row> rows = new LinkedHashMap<>();
    for (Map<String, String> award : awards) {
      Tournament tournament = tournaments.get(award.get("OverviewPage"));
      String title = blankToNull(award.get("Display"));
      String winner = blankToNull(award.get("Player"));
      if (tournament == null || title == null || winner == null) {
        continue;
      }
      Matcher ranked = RANKED_AWARD.matcher(title);
      Integer rank = null;
      if (ranked.matches()) {
        rank = Integer.valueOf(ranked.group(1));
        title = ranked.group(2);
      } else if (title.startsWith("All") && title.endsWith("Pro Team")) {
        rank = 1;
      }
      Player player = playersByName.get(lower(winner));
      // A coaching staff award names the team, and some awards go to people who did not play.
      String name =
          player != null ? player.nickname() : winner.replaceFirst("\\s*\\([^)]*\\)$", "");
      String teamName = blankToNull(award.get("Team"));
      Row row = Awards.TABLE.row();
      row.set(Awards.TOURNAMENT, tournament.name());
      row.set(Awards.YEAR, tournament.year());
      row.set(Awards.COMPETITION, tournament.competition());
      row.set(Awards.SPLIT, tournament.split());
      row.set(Awards.AWARD, title);
      row.set(Awards.TEAM_RANK, rank);
      row.set(Awards.PLAYER_ID, player == null ? null : player.id());
      row.set(Awards.NAME, name);
      Integer team =
          player == null ? null : teamOfPlayer.get(new Played(tournament.name(), player.id()));
      if (team == null && teamName != null) {
        team = teamNames.find(teamName, tournament.teams());
      }
      row.set(Awards.TEAM_ID, team);
      rows.putIfAbsent(String.join("\n", tournament.name(), title, "" + rank, lower(winner)), row);
    }
    return List.copyOf(rows.values());
  }

  /** One stint as Tenures has it; {@code left} is null while it goes on. */
  private record Stint(String team, LocalDate joined, LocalDate left) {}

  /**
   * @param playersByName lower-case player page or scoreboard link to the player
   * @param clubOf every team name in the stints to its club
   */
  static List<Row> playerTeams(
      List<Map<String, String>> tenures,
      TeamNames teamNames,
      Map<String, Player> playersByName,
      Map<String, String> clubOf) {
    Map<Integer, List<Stint>> byPlayer = new TreeMap<>();
    for (Map<String, String> tenure : tenures) {
      Player player = playersByName.get(lower(tenure.get("Page")));
      String team = blankToNull(tenure.get("Team"));
      if (player == null || team == null) {
        continue;
      }
      byPlayer
          .computeIfAbsent(player.id(), id -> new ArrayList<>())
          .add(new Stint(team, date(tenure.get("DateJoin")), date(tenure.get("DateLeave"))));
    }
    Comparator<Stint> order =
        Comparator.comparing(
                Stint::joined, Comparator.nullsFirst(Comparator.<LocalDate>naturalOrder()))
            .thenComparing(Stint::left, Comparator.nullsLast(Comparator.<LocalDate>naturalOrder()))
            .thenComparing(Stint::team);
    List<Row> rows = new ArrayList<>();
    byPlayer.forEach((player, stints) -> {
      List<Stint> merged = new ArrayList<>();
      // The last stint at each team page, to extend it.
      Map<String, Integer> last = new HashMap<>();
      for (Stint stint : stints.stream().sorted(order).toList()) {
        String page = lower(teamNames.page(stint.team()));
        Integer index = last.get(page);
        if (index != null && continues(merged.get(index), stint)) {
          Stint before = merged.get(index);
          merged.set(
              index, new Stint(stint.team(), before.joined(), later(before.left(), stint.left())));
        } else {
          last.put(page, merged.size());
          merged.add(stint);
        }
      }
      for (Stint stint : merged) {
        Row row = PlayerTeams.TABLE.row();
        row.set(PlayerTeams.PLAYER_ID, player);
        row.set(PlayerTeams.TEAM_NAME, stint.team());
        row.set(PlayerTeams.ORGANIZATION, clubOf.get(stint.team()));
        row.set(PlayerTeams.JOINED_ON, stint.joined());
        row.set(PlayerTeams.LEFT_ON, stint.left());
        rows.add(row);
      }
    });
    return rows;
  }

  private static boolean continues(Stint before, Stint next) {
    return before.left() == null
        || (next.joined() != null
            && !next.joined().isAfter(before.left().plusDays(SAME_STINT_DAYS)));
  }

  /** The later end of two stints; null (still there) is the latest. */
  private static LocalDate later(LocalDate a, LocalDate b) {
    if (a == null || b == null) {
      return null;
    }
    return a.isAfter(b) ? a : b;
  }

  private static LocalDate date(String value) {
    String text = blankToNull(value);
    return text == null ? null : LocalDate.parse(text);
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }

  private static String lower(String value) {
    return value == null ? "" : value.toLowerCase(Locale.ROOT);
  }
}
