package com.cblolz.transform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.cblolz.transform.Tables.Awards;
import com.cblolz.transform.Tables.PlayerTeams;
import com.cblolz.transform.Tables.TournamentResults;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class HistoryRowsTest {

  private static final String REGULAR = "CBLOL/2024 Season/Split 2";
  private static final String PLAYOFFS = "CBLOL/2024 Season/Split 2 Playoffs";
  private static final String PROMOTION = "CBLOL/2027 Season/Promotion";

  private static final TeamNames TEAMS =
      new TeamNames(
          List.of(
              new TeamNames.Team(1, "paiN Gaming", "paiN Gaming", "PAIN"),
              new TeamNames.Team(2, "Vivo Keyd Stars", "Vivo Keyd Stars", "VKS"),
              new TeamNames.Team(3, "Netshoes Miners", "Miners", null)),
          Map.of("netshoes miners", "Miners", "keyd", "Vivo Keyd Stars"));

  private static final Map<String, HistoryRows.Tournament> TOURNAMENTS =
      Map.of(
          REGULAR,
          new HistoryRows.Tournament("CBLOL 2024 Split 2", 2024, "split", 2, false, Set.of(1, 2)),
          PLAYOFFS,
          new HistoryRows.Tournament(
              "CBLOL 2024 Split 2 Playoffs", 2024, "split", 2, true, Set.of(1, 2)),
          PROMOTION,
          new HistoryRows.Tournament(
              "CBLOL 2027 Promotion", 2027, "promotion", null, false, Set.of(3)));

  private static Map<String, String> result(String page, String team, String place) {
    return Map.of("OverviewPage", page, "Team", team, "PlaceNumber", place, "Qualified", "0");
  }

  @Test
  void onlyFirstPlaceWithPlayoffsIsATitle() {
    List<Row> rows =
        HistoryRows.results(
            List.of(
                result(REGULAR, "Vivo Keyd Stars", "1"),
                result(PLAYOFFS, "paiN Gaming", "1"),
                result(PLAYOFFS, "Keyd", "2"),
                // A page without games in the data is left out.
                result("CBLOL/2027 Season/Cup", "paiN Gaming", "1")),
            TOURNAMENTS,
            TEAMS);

    assertThat(rows)
        .extracting(
            row -> row.get(TournamentResults.PHASE),
            row -> row.get(TournamentResults.TEAM_ID),
            row -> row.get(TournamentResults.CHAMPION),
            row -> row.get(TournamentResults.QUALIFIED))
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple("regular_season", 2, false, null),
            org.assertj.core.groups.Tuple.tuple("playoffs", 1, true, null),
            org.assertj.core.groups.Tuple.tuple("playoffs", 2, false, null));
  }

  @Test
  void aPromotionSaysWhoQualified() {
    List<Row> rows =
        HistoryRows.results(
            List.of(Map.of("OverviewPage", PROMOTION, "Team", "Netshoes Miners", "Qualified", "1")),
            TOURNAMENTS,
            TEAMS);

    assertThat(rows.get(0).get(TournamentResults.PLACE)).isNull();
    assertThat(rows.get(0).get(TournamentResults.CHAMPION)).isFalse();
    assertThat(rows.get(0).get(TournamentResults.QUALIFIED)).isTrue();
  }

  @Test
  void aResultOfATeamThatDidNotPlayStopsTheBuild() {
    assertThatThrownBy(
            () -> HistoryRows.results(List.of(result(PLAYOFFS, "Nobody", "1")), TOURNAMENTS, TEAMS))
        .hasMessageContaining("Nobody");
    assertThatThrownBy(() ->
            HistoryRows.results(
                List.of(
                    result(PLAYOFFS, "paiN Gaming", "1"), result(PLAYOFFS, "Vivo Keyd Stars", "1")),
                TOURNAMENTS,
                TEAMS))
        .hasMessageContaining("two champions");
  }

  @Test
  void awardsKeepTheRankAndTakeTheTeamFromTheGames() {
    Map<String, HistoryRows.Player> players =
        Map.of("kaze (lucas fe)", new HistoryRows.Player(7, "Kaze"));
    Map<HistoryRows.Played, Integer> played =
        Map.of(new HistoryRows.Played("CBLOL 2024 Split 2", 7), 2);

    List<Row> rows =
        HistoryRows.awards(
            List.of(
                award("2nd All Pro Team", "Kaze (Lucas Fe)", "REDC"),
                award("All Pro Team", "Kaze (Lucas Fe)", "REDC"),
                award("All Pro Team", "Kaze (Lucas Fe)", "REDC"),
                award("Coaching Staff", "paiN Gaming", "PAIN"),
                award("Most Valuable Player", "Someone (João)", "XYZ")),
            TOURNAMENTS,
            TEAMS,
            players,
            played);

    assertThat(rows)
        .extracting(
            row -> row.get(Awards.AWARD),
            row -> row.get(Awards.TEAM_RANK),
            row -> row.get(Awards.PLAYER_ID),
            row -> row.get(Awards.NAME),
            row -> row.get(Awards.TEAM_ID))
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple("All Pro Team", 2, 7, "Kaze", 2),
            org.assertj.core.groups.Tuple.tuple("All Pro Team", 1, 7, "Kaze", 2),
            org.assertj.core.groups.Tuple.tuple("Coaching Staff", null, null, "paiN Gaming", 1),
            org.assertj.core.groups.Tuple.tuple(
                "Most Valuable Player", null, null, "Someone", null));
  }

  private static Map<String, String> award(String title, String player, String team) {
    return Map.of("OverviewPage", REGULAR, "Display", title, "Player", player, "Team", team);
  }

  @Test
  void renewalsAreOneStintAndALaterReturnIsAnother() {
    Map<String, HistoryRows.Player> players = Map.of("robo", new HistoryRows.Player(1, "Robo"));
    List<Row> rows =
        HistoryRows.playerTeams(
            List.of(
                stint("Robo", "paiN Gaming", "2025-12-20", "2026-04-30"),
                stint("Robo", "paiN Gaming", "2026-04-30", ""),
                // The same row twice: Tenures answers once per spelling of the name.
                stint("Robo", "paiN Gaming", "2026-04-30", ""),
                stint("Robo", "Keyd", "2015-11-11", "2015-11-16"),
                stint("Robo", "Vivo Keyd Stars", "2015-12-04", "2016-11-20"),
                stint("Robo", "paiN Gaming", "2020-05-26", "2021-11-15"),
                stint("Somebody else", "paiN Gaming", "2020-01-01", "")),
            TEAMS,
            players,
            Map.of(
                "Keyd",
                "Vivo Keyd Stars",
                "Vivo Keyd Stars",
                "Vivo Keyd Stars",
                "paiN Gaming",
                "paiN Gaming"));

    assertThat(rows)
        .extracting(
            row -> row.get(PlayerTeams.TEAM_NAME),
            row -> row.get(PlayerTeams.ORGANIZATION),
            row -> row.get(PlayerTeams.JOINED_ON),
            row -> row.get(PlayerTeams.LEFT_ON))
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple(
                "Vivo Keyd Stars",
                "Vivo Keyd Stars",
                LocalDate.parse("2015-11-11"),
                LocalDate.parse("2016-11-20")),
            org.assertj.core.groups.Tuple.tuple(
                "paiN Gaming",
                "paiN Gaming",
                LocalDate.parse("2020-05-26"),
                LocalDate.parse("2021-11-15")),
            org.assertj.core.groups.Tuple.tuple(
                "paiN Gaming", "paiN Gaming", LocalDate.parse("2025-12-20"), null));
  }

  private static Map<String, String> stint(String page, String team, String joined, String left) {
    return Map.of("Page", page, "Team", team, "DateJoin", joined, "DateLeave", left);
  }
}
