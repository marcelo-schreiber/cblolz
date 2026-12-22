package com.cblolz.ingest;

import static java.util.stream.Collectors.counting;
import static java.util.stream.Collectors.groupingBy;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Finds games that were played and Leaguepedia does not have yet. While a tournament is on, editors
 * fill the tables over hours or days: a snapshot taken halfway would build fine and give wrong
 * standings. The schedule says what should be there.
 */
final class Completeness {

  /** How long after its start a series without a result counts as missing one. */
  private static final Duration RESULT_DUE = Duration.ofHours(12);

  private static final DateTimeFormatter CARGO_TIME =
      DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

  private Completeness() {}

  /**
   * @param cargo the snapshot's Cargo tables, by name
   * @return one line per series or game with something missing; empty when nothing is
   */
  static List<String> gaps(Map<String, List<Map<String, String>>> cargo, Instant now) {
    Map<String, Long> played =
        cargo.get("scoreboard_games").stream()
            .collect(groupingBy(g -> text(g, "MatchId"), counting()));
    // A forfeited game counts in the series' score, but nobody played it.
    Map<String, Long> forfeited =
        cargo.get("match_schedule_games").stream()
            .filter(game -> "1".equals(game.get("FF")))
            .collect(groupingBy(g -> text(g, "MatchId"), counting()));
    List<String> gaps = new ArrayList<>();
    for (Map<String, String> series : cargo.get("match_schedule")) {
      String id = text(series, "MatchId");
      long score = number(series, "Team1Score") + number(series, "Team2Score");
      long expected = score - forfeited.getOrDefault(id, 0L);
      long found = played.getOrDefault(id, 0L);
      if (found < expected) {
        gaps.add("%s: %d of %d games".formatted(id, found, expected));
      } else if (text(series, "Winner").isEmpty() && resultDue(series, now)) {
        gaps.add(id + ": no result");
      }
    }
    Set<String> withRiotData =
        cargo.get("postgame_metadata").stream()
            .map(row -> text(row, "GameId"))
            .collect(Collectors.toSet());
    for (Map<String, String> game : cargo.get("scoreboard_games")) {
      if (!withRiotData.contains(text(game, "GameId"))) {
        gaps.add(text(game, "GameId") + ": no Riot data");
      }
    }
    return List.copyOf(gaps);
  }

  private static boolean resultDue(Map<String, String> series, Instant now) {
    String start = text(series, "DateTimeUTC");
    return !start.isEmpty()
        && LocalDateTime.parse(start, CARGO_TIME)
            .toInstant(ZoneOffset.UTC)
            .plus(RESULT_DUE)
            .isBefore(now);
  }

  private static long number(Map<String, String> row, String field) {
    String value = text(row, field);
    return value.isEmpty() ? 0 : Long.parseLong(value);
  }

  private static String text(Map<String, String> row, String field) {
    return Objects.toString(row.get(field), "").strip();
  }
}
