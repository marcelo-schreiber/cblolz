package com.cblolz.replay;

import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryResult;
import com.cblolz.query.SqlExecutor;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The replay of one game ({@code GET /api/games/{id}/replay}): the game with its video links, the
 * players, the events, the gold per minute, each player per minute and the purchases, as one JSON
 * document. Built from {@link FixedQuery} statements (no LLM, no budget) and kept for the last
 * {@code cacheSize} games asked (~100 KB each), since the database never changes while the app
 * runs.
 */
public final class ReplayService {

  private static final Logger log = LoggerFactory.getLogger(ReplayService.class);

  /** The parts of the document after {@code game}, and the query of each. */
  private static final Map<String, FixedQuery> PARTS =
      Map.of(
          "players", FixedQuery.PLAYERS,
          "events", FixedQuery.EVENTS,
          "team_frames", FixedQuery.TEAM_FRAMES,
          "player_frames", FixedQuery.PLAYER_FRAMES,
          "item_purchases", FixedQuery.ITEM_PURCHASES);

  private static final List<String> ORDER =
      List.of("players", "events", "team_frames", "player_frames", "item_purchases");

  private final SqlExecutor executor;
  private final ObjectMapper json;
  private final Map<String, byte[]> cache;

  public ReplayService(SqlExecutor executor, ObjectMapper json, int cacheSize) {
    this.executor = executor;
    this.json = json;
    this.cache =
        new LinkedHashMap<>(16, 0.75f, true) {
          @Override
          protected boolean removeEldestEntry(Map.Entry<String, byte[]> eldest) {
            return size() > cacheSize;
          }
        };
  }

  /**
   * The replay as JSON, or null if there is no such game.
   *
   * @throws com.cblolz.query.QueryException if the worker cannot answer now
   */
  public byte[] replay(String id) {
    if (!FixedQuery.isGameId(id)) {
      return null;
    }
    synchronized (cache) {
      byte[] cached = cache.get(id);
      if (cached != null) {
        return cached;
      }
    }
    QueryResult game = executor.runFixed(FixedQuery.GAME, id);
    if (game.rows().isEmpty()) {
      return null;
    }
    Map<String, Object> document = new LinkedHashMap<>();
    document.put("game", Rows.byName(game, game.rows().getFirst()));
    for (String part : ORDER) {
      QueryResult result = executor.runFixed(PARTS.get(part), id);
      if (result.truncated()) {
        // A game the limits do not fit: shown in part, and worth a look.
        log.warn("Replay {} of {} was cut: {}", part, id, result.truncations());
      }
      document.put(part, Rows.all(result));
    }
    byte[] body;
    try {
      body = json.writeValueAsBytes(document);
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("Cannot write the replay of " + id, e);
    }
    synchronized (cache) {
      cache.put(id, body);
    }
    return body;
  }
}
