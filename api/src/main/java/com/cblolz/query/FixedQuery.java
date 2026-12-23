package com.cblolz.query;

import java.util.regex.Pattern;

/**
 * Queries written here, never by the LLM: the replay of one game ({@code GET
 * /api/games/{id}/replay}), the labels of every game and the names closest to a misspelled one. The
 * app names one and gives its argument; the worker runs the SQL below as a prepared statement with
 * the argument bound, so no text of the request becomes SQL. They skip {@link SqlValidator} (they
 * read the {@code media} schema, which generated SQL may not) but keep everything else: the
 * worker's memory cap, the statement timeout, the deadline after which the app kills the worker,
 * and a row and size limit of their own (a replay is far more than {@code query.max-rows}).
 */
public enum FixedQuery {
  /** One row: the game, its teams and its video links. */
  GAME(
      1,
      """
      SELECT g.id, g.tournament, g.round_name, g.game_in_series, g.best_of, g.start_time_utc,
        g.duration_seconds, g.patch, g.blue_team_id, g.red_team_id,
        b.name AS blue_team, r.name AS red_team, w.name AS winner,
        v.game_start_url AS vod_game_start, v.vod_url,
        regexp_extract(g.game_version, '^[0-9]+[.][0-9]+') || '.1' AS ddragon_version
      FROM games g
      JOIN teams b ON b.id = g.blue_team_id
      JOIN teams r ON r.id = g.red_team_id
      JOIN teams w ON w.id = g.winner_team_id
      LEFT JOIN media.game_vods v ON v.game_id = g.id
      WHERE g.id = ?
      """),
  /** The ten players, blue side first, top to support. */
  PLAYERS(
      10,
      """
      SELECT s.player_id, p.nickname, s.team_id, t.name AS team, s.side, s.role, s.champion,
        c.ddragon_key, s.win, s.kills, s.deaths, s.assists, s.gold, s.cs,
        s.damage_to_champions, s.vision_score, s.items, s.keystone, s.summoner_spells
      FROM player_game_stats s
      JOIN players p ON p.id = s.player_id
      JOIN teams t ON t.id = s.team_id
      JOIN champions c ON c.id = s.champion_id
      WHERE s.game_id = ?
      ORDER BY s.side, list_position(['top', 'jungle', 'mid', 'adc', 'support'], s.role)
      """),
  /** Kills, objectives and structures, by time. */
  EVENTS(
      3000,
      """
      SELECT e.game_time_seconds AS t, e.event_type, e.subtype, t.name AS team, e.team_id,
        k.nickname AS killer, v.nickname AS victim,
        (SELECT list(a.nickname ORDER BY a.nickname) FROM players a
          WHERE list_contains(e.assisting_player_ids, a.id)) AS assists,
        e.lane, e.first_blood, e.bounty_gold, e.shutdown_gold,
        e.position_x AS x, e.position_y AS y
      FROM game_events e
      LEFT JOIN teams t ON t.id = e.team_id
      LEFT JOIN players k ON k.id = e.player_id
      LEFT JOIN players v ON v.id = e.victim_player_id
      WHERE e.game_id = ?
      ORDER BY e.game_time_seconds, e.event_type
      """),
  /** Each team's gold per minute. */
  TEAM_FRAMES(
      400,
      """
      SELECT minute, team_id, gold, gold_diff FROM team_frames
      WHERE game_id = ? ORDER BY minute, team_id
      """),
  /** Each player per minute: gold, level, CS and where they were. */
  PLAYER_FRAMES(
      2000,
      """
      SELECT f.minute, p.nickname, f.team_id, f.role, f.total_gold, f.level, f.cs,
        f.position_x AS x, f.position_y AS y
      FROM player_frames f JOIN players p ON p.id = f.player_id
      WHERE f.game_id = ? ORDER BY f.minute, p.nickname
      """),
  /** Every purchase, by time (the replay shows the items a player held at each moment). */
  ITEM_PURCHASES(
      3000,
      """
      SELECT i.game_time_seconds AS t, p.nickname, i.item_id, it.name_pt AS item
      FROM item_purchases i
      JOIN players p ON p.id = i.player_id
      LEFT JOIN items it ON it.id = i.item_id
      WHERE i.game_id = ? ORDER BY i.game_time_seconds, p.nickname
      """),
  /** Every game, to name the ones an answer is about. The argument is ignored. */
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
      WHERE CAST(? AS VARCHAR) IS NOT NULL
      ORDER BY g.id
      """),
  /**
   * For each text of the argument (separated by %) that is in no name of the database, the most
   * similar player, team or champion (or one word of it): the text, the text and the name in
   * lower-case letters and digits, the name as it is and what it names. The other names only tell
   * that a text is not a typo. The threshold was measured on the names of 2026-12: it fixes 52 of
   * 54 typos and changes 2 of 247 other texts (players of other leagues, runes, rounds).
   */
  CLOSEST_NAMES(
      1000,
      """
      WITH candidates AS (
        SELECT 'player' AS kind, nickname AS name FROM players
        UNION SELECT 'team', unnest([name, organization, short_name]) FROM teams
        UNION SELECT 'champion', name FROM champions
      ), words AS (
        SELECT kind, name FROM candidates
        UNION SELECT kind, unnest(string_split(name, ' ')) FROM candidates
      ), known AS (
        SELECT name FROM candidates
        UNION SELECT unnest([real_name, country]) FROM players
        UNION SELECT unnest([team_name, organization]) FROM player_teams
        UNION SELECT unnest([name_pt, name_en]) FROM items
        UNION SELECT name FROM awards
        UNION SELECT keystone FROM player_game_stats
      ), plain AS (
        SELECT source, kind, name,
          regexp_replace(strip_accents(lower(name)), '[^a-z0-9]', '', 'g') AS plain
        FROM (
          SELECT 'typed' AS source, NULL AS kind,
            unnest(string_split(CAST(? AS VARCHAR), '%')) AS name
          UNION ALL SELECT 'word', kind, name FROM words
          UNION ALL SELECT 'known', NULL, name FROM known
        )
      )
      SELECT DISTINCT ON (t.name) t.name AS typed, t.plain AS typed_plain, w.plain AS closest,
        w.name AS name, w.kind AS kind
      FROM plain t JOIN plain w ON w.source = 'word' AND w.plain <> ''
      WHERE t.source = 'typed' AND jaro_winkler_similarity(t.plain, w.plain) >= 0.91
        AND NOT EXISTS (
          SELECT 1 FROM plain k WHERE k.source = 'known' AND contains(k.plain, t.plain))
      ORDER BY t.name, jaro_winkler_similarity(t.plain, w.plain) DESC, w.name, w.kind
      """);

  /** A games.id: Leaguepedia's GameId, letters, digits and underscores. */
  private static final Pattern GAME_ID = Pattern.compile("[A-Za-z0-9_]{1,64}");

  /** Bytes of one result (as counted by the engine), whatever the query. */
  public static final int MAX_BYTES = 768 * 1024;

  private final int maxRows;
  private final String sql;

  FixedQuery(int maxRows, String sql) {
    this.maxRows = maxRows;
    this.sql = sql;
  }

  /** A game id, or for {@link #CLOSEST_NAMES} the words of a question and of its SQL. */
  public int maxArgumentChars() {
    return this == CLOSEST_NAMES ? 1000 : 64;
  }

  public int maxRows() {
    return maxRows;
  }

  String sql() {
    return sql;
  }

  /** Whether {@code id} can be a games.id (checked before it goes anywhere). */
  public static boolean isGameId(String id) {
    return id != null && GAME_ID.matcher(id).matches();
  }
}
