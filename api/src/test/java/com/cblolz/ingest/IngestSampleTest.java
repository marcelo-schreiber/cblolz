package com.cblolz.ingest;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class IngestSampleTest {

  @Test
  void keepsTheFirstGamesOfEachPageAndTabWithTheirRowsAndSeries() {
    Map<String, List<Map<String, String>>> cargo = new LinkedHashMap<>();
    cargo.put("tournaments", List.of(Map.of("OverviewPage", "A"), Map.of("OverviewPage", "B")));
    cargo.put(
        "scoreboard_games",
        List.of(
            game("A_w1_2", "A", "m1"),
            game("A_w1_1", "A", "m1"),
            game("A_w2_1", "A", "m2"),
            game("B_f_1", "B", "m3"),
            game("B_f_2", "B", "m3")));
    cargo.put(
        "match_schedule",
        List.of(
            Map.of("MatchId", "m1", "Tab", "Week 1"),
            Map.of("MatchId", "m2", "Tab", "Week 2"),
            Map.of("MatchId", "m3", "Tab", "Finals")));
    cargo.put(
        "scoreboard_players",
        List.of(Map.of("GameId", "A_w1_1", "Link", "x"), Map.of("GameId", "A_w1_2", "Link", "y")));
    for (String table : List.of("picks_and_bans", "match_schedule_games", "postgame_metadata")) {
      cargo.put(table, List.of(Map.of("GameId", "B_f_1"), Map.of("GameId", "B_f_2")));
    }

    Map<String, List<Map<String, String>>> sample = IngestSample.keep(cargo, 1);

    assertThat(sample.keySet()).containsExactlyElementsOf(cargo.keySet());
    assertThat(sample.get("tournaments")).hasSize(2);
    assertThat(sample.get("scoreboard_games"))
        .extracting(row -> row.get("GameId"))
        .containsExactly("A_w1_1", "A_w2_1", "B_f_1");
    assertThat(sample.get("scoreboard_players"))
        .containsExactly(cargo.get("scoreboard_players").getFirst());
    assertThat(sample.get("match_schedule")).hasSize(3);
    assertThat(sample.get("postgame_metadata")).containsExactly(Map.of("GameId", "B_f_1"));
    assertThat(IngestSample.keep(cargo, 2).get("scoreboard_games")).hasSize(5);
  }

  private static Map<String, String> game(String id, String page, String match) {
    return Map.of("GameId", id, "OverviewPage", page, "MatchId", match);
  }
}
