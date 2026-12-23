package com.cblolz.query;

/**
 * Queries written here, never by the LLM: the labels of every game. The app names one and the
 * worker runs the SQL below, so no text of the app becomes SQL. They skip {@link SqlValidator}
 * (they read the {@code media} schema, which generated SQL may not) but keep everything else: the
 * worker's memory cap, the statement timeout, the deadline after which the app kills the worker,
 * and a row and size limit of their own (far more than {@code query.max-rows}).
 */
public enum FixedQuery {
  /** Every game, to name the ones an answer is about. */
  GAME_LABELS(
      20_000,
      """
      SELECT g.id, b.name AS blue_team, r.name AS red_team, g.tournament, g.round_name,
        g.game_in_series, g.best_of, g.duration_seconds,
        v.game_start_url IS NOT NULL OR v.vod_url IS NOT NULL AS has_vod
      FROM games g
      JOIN teams b ON b.id = g.blue_team_id
      JOIN teams r ON r.id = g.red_team_id
      LEFT JOIN media.game_vods v ON v.game_id = g.id
      ORDER BY g.id
      """);

  /** Bytes of one result (as counted by the engine), whatever the query. */
  public static final int MAX_BYTES = 768 * 1024;

  private final int maxRows;
  private final String sql;

  FixedQuery(int maxRows, String sql) {
    this.maxRows = maxRows;
    this.sql = sql;
  }

  public int maxRows() {
    return maxRows;
  }

  String sql() {
    return sql;
  }
}
