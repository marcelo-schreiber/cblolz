package com.cblolz.query;

/**
 * Queries written here, never by the LLM: the labels of every game, the nicknames, the names with a
 * dot and those closest to a misspelled one. The app names one and, if it takes one, gives its
 * argument; the worker runs the SQL below as a prepared statement with the argument bound, so no
 * text of the app becomes SQL. They skip {@link SqlValidator} (they may read the {@code media}
 * schema, which generated SQL may not) but keep everything else: the worker's memory cap, the
 * statement timeout, the deadline after which the app kills the worker, and a row and size limit of
 * their own (far more than {@code query.max-rows}).
 */
public enum FixedQuery {
  /** Every game, to name the ones an answer is about. */
  GAME_LABELS(
      20_000,
      0,
      """
      SELECT g.id, b.name AS blue_team, r.name AS red_team, g.tournament, g.round_name,
        g.game_in_series, g.best_of, g.duration_seconds,
        v.game_start_url IS NOT NULL OR v.vod_url IS NOT NULL AS has_vod
      FROM games g
      JOIN teams b ON b.id = g.blue_team_id
      JOIN teams r ON r.id = g.red_team_id
      LEFT JOIN media.game_vods v ON v.game_id = g.id
      ORDER BY g.id
      """),
  /** Every player's nickname, to tell the ones that are also ordinary words (Mago). */
  NICKNAMES(1000, 0, "SELECT DISTINCT nickname FROM players"),
  /** The names with a dot, some of which look like a web address (INTZ.Genesis). */
  DOTTED_NAMES(
      1000,
      0,
      """
      SELECT DISTINCT name FROM (
        SELECT unnest([team_name, organization]) AS name FROM player_teams
        UNION ALL SELECT unnest([name, organization, short_name]) FROM teams
        UNION ALL SELECT unnest([nickname, real_name]) FROM players
        UNION ALL SELECT name FROM champions
      ) WHERE contains(name, '.')
      """),
  /**
   * For each text of the argument (separated by %) that is in no name of the database, the most
   * similar player, team or champion (or one word of it): the text, the text and the name in
   * lower-case letters and digits, the name as it is and what it names. The other names and the
   * categories (role, side, event) only tell that a text is not a typo: a player called Suport must
   * not take the place of 'support'. The threshold was measured on the names of 2026-12: it fixes
   * 52 of 54 typos and changes 2 of 247 other texts (players of other leagues, runes, rounds).
   */
  CLOSEST_NAMES(
      1000,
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
        UNION SELECT unnest(string_split(all_names, ' ')) FROM teams
        UNION SELECT unnest([real_name, country]) FROM players
        UNION SELECT unnest([team_name, organization]) FROM player_teams
        UNION SELECT unnest([name_pt, name_en]) FROM items
        UNION SELECT name FROM awards
        UNION SELECT keystone FROM player_game_stats
        UNION SELECT rune_tree FROM player_game_stats
        UNION SELECT league FROM games
        UNION SELECT competition FROM games
        UNION SELECT round_name FROM games
        UNION SELECT side FROM picks_bans
        UNION SELECT role FROM picks_bans
        UNION SELECT action FROM picks_bans
        UNION SELECT event_type FROM game_events
        UNION SELECT subtype FROM game_events
        UNION SELECT lane FROM game_events
        UNION SELECT involvement FROM kill_participants
        UNION SELECT phase FROM tournament_results
        UNION SELECT spell FROM spell_casts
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

  /** Bytes of one result (as counted by the engine), whatever the query. */
  public static final int MAX_BYTES = 768 * 1024;

  private final int maxRows;
  private final int maxArgumentChars;
  private final String sql;

  FixedQuery(int maxRows, int maxArgumentChars, String sql) {
    this.maxRows = maxRows;
    this.maxArgumentChars = maxArgumentChars;
    this.sql = sql;
  }

  /** The longest argument it takes; 0 for a query without one. */
  public int maxArgumentChars() {
    return maxArgumentChars;
  }

  /** Whether {@code argument} (null: none) is there exactly when the query takes one, and fits. */
  boolean accepts(String argument) {
    return argument == null
        ? maxArgumentChars == 0
        : maxArgumentChars > 0 && argument.length() <= maxArgumentChars;
  }

  public int maxRows() {
    return maxRows;
  }

  String sql() {
    return sql;
  }
}
