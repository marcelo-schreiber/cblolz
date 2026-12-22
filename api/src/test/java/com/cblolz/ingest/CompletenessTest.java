package com.cblolz.ingest;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class CompletenessTest {

  private static final Instant MONDAY = Instant.parse("2027-01-25T12:00:00Z");

  @Test
  void aFinishedSeriesNeedsAllItsGames() {
    assertThat(gaps(series("m1", "2", "1", "1"), List.of(game("m1", 1), game("m1", 2))))
        .containsExactly("m1: 2 of 3 games");
    assertThat(
            gaps(series("m1", "2", "1", "1"), List.of(game("m1", 1), game("m1", 2), game("m1", 3))))
        .isEmpty();
  }

  @Test
  void aForfeitedGameIsNotExpected() {
    Map<String, String> forfeit = Map.of("GameId", "m1_3", "MatchId", "m1", "FF", "1");

    assertThat(
            Completeness.gaps(
                cargo(
                    series("m1", "3", "0", "1"),
                    List.of(game("m1", 1), game("m1", 2)),
                    List.of(forfeit)),
                MONDAY))
        .isEmpty();
  }

  @Test
  void aSeriesPlayedDaysAgoNeedsAResultAndAFutureOneDoesNot() {
    assertThat(gaps(unplayed("2027-01-24 16:00:00"), List.of())).containsExactly("m1: no result");
    assertThat(gaps(unplayed("2027-01-25 08:00:00"), List.of())).isEmpty();
    assertThat(gaps(unplayed("2027-01-30 16:00:00"), List.of())).isEmpty();
    assertThat(gaps(unplayed(""), List.of())).isEmpty();
  }

  @Test
  void aGameNeedsItsRiotData() {
    Map<String, List<Map<String, String>>> cargo =
        Map.of(
            "match_schedule", List.of(series("m1", "1", "0", "1")),
            "match_schedule_games", List.of(),
            "scoreboard_games", List.of(game("m1", 1)),
            "postgame_metadata", List.of());

    assertThat(Completeness.gaps(cargo, MONDAY)).containsExactly("m1_1: no Riot data");
  }

  private static List<String> gaps(Map<String, String> series, List<Map<String, String>> games) {
    return Completeness.gaps(cargo(series, games, List.of()), MONDAY);
  }

  private static Map<String, List<Map<String, String>>> cargo(
      Map<String, String> series,
      List<Map<String, String>> games,
      List<Map<String, String>> scheduled) {
    return Map.of(
        "match_schedule", List.of(series),
        "match_schedule_games", scheduled,
        "scoreboard_games", games,
        "postgame_metadata", games);
  }

  private static Map<String, String> game(String match, int number) {
    return Map.of("GameId", match + "_" + number, "MatchId", match);
  }

  private static Map<String, String> series(
      String id, String score1, String score2, String winner) {
    return Map.of(
        "MatchId", id,
        "Team1Score", score1,
        "Team2Score", score2,
        "Winner", winner,
        "DateTimeUTC", "2027-01-23 16:00:00");
  }

  private static Map<String, String> unplayed(String start) {
    return Map.of(
        "MatchId", "m1", "Team1Score", "", "Team2Score", "", "Winner", "", "DateTimeUTC", start);
  }
}
