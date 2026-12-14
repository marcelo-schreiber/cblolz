package com.cblolz.ingest;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * A small snapshot that still reaches every stage: the first N games (by GameId) of each tournament
 * page and MatchSchedule tab, with every per-game Cargo table cut to those games. The transformer
 * then sees every page, every tab and every season's JSON format, at a fraction of the downloads.
 */
final class IngestSample {

  /** Cargo tables with one row per game (or per player in a game), cut by GameId. */
  private static final List<String> BY_GAME =
      List.of(
          "scoreboard_games",
          "scoreboard_players",
          "picks_and_bans",
          "match_schedule_games",
          "postgame_metadata");

  private IngestSample() {}

  /**
   * @param cargo the tournament-wide Cargo tables, by name
   * @param gamesPerTab how many games to keep per page and tab
   * @return the same tables, cut to the sampled games and their series
   */
  static Map<String, List<Map<String, String>>> keep(
      Map<String, List<Map<String, String>>> cargo, int gamesPerTab) {
    Map<String, String> tabByMatch = new HashMap<>();
    for (Map<String, String> serie : cargo.get("match_schedule")) {
      tabByMatch.put(serie.get("MatchId"), Objects.toString(serie.get("Tab"), ""));
    }
    List<Map<String, String>> games = new ArrayList<>(cargo.get("scoreboard_games"));
    games.sort(Comparator.comparing(game -> Objects.toString(game.get("GameId"), "")));
    Map<String, Integer> keptPerTab = new HashMap<>();
    Set<String> gameIds = new HashSet<>();
    Set<String> matchIds = new HashSet<>();
    for (Map<String, String> game : games) {
      String key = game.get("OverviewPage") + "\n" + tabByMatch.get(game.get("MatchId"));
      if (keptPerTab.merge(key, 1, Integer::sum) <= gamesPerTab) {
        gameIds.add(game.get("GameId"));
        matchIds.add(game.get("MatchId"));
      }
    }
    Map<String, List<Map<String, String>>> sample = new LinkedHashMap<>();
    cargo.forEach((name, rows) -> {
      if (BY_GAME.contains(name)) {
        sample.put(name, rows.stream().filter(r -> gameIds.contains(r.get("GameId"))).toList());
      } else if ("match_schedule".equals(name)) {
        sample.put(name, rows.stream().filter(r -> matchIds.contains(r.get("MatchId"))).toList());
      } else {
        sample.put(name, rows);
      }
    });
    return sample;
  }
}
