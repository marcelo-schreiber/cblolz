package com.cblolz.replay;

import com.cblolz.Language;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Array;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.stream.Stream;
import java.util.zip.Deflater;
import java.util.zip.GZIPOutputStream;
import org.duckdb.DuckDBDriver;

/**
 * Writes the replay of every game ({@code GET /api/games/{id}/replay}), one compressed JSON
 * document each ({@link ReplayFiles} serves them): the game with its video links, the players, the
 * draft, the events, the gold per minute, each player per minute and the purchases. Runs once, with
 * the transform: a replay then costs the server a file read, and never the process that answers the
 * questions (RT-021).
 */
public final class ReplayExport {

  /** Games per round of queries: few queries, and only this many documents in memory. */
  private static final int BATCH = 50;

  /** The parts of the document after {@code game}, in order. */
  private static final Map<String, String> PARTS = new LinkedHashMap<>();

  /** One row per game: the game, its teams and its video links. */
  private static final String GAME =
      """
      SELECT g.id AS game_id, g.id, g.tournament, g.round_name, g.game_in_series, g.best_of,
        g.start_time_utc, g.duration_seconds, g.patch, g.blue_team_id, g.red_team_id,
        b.name AS blue_team, r.name AS red_team, w.name AS winner,
        v.game_start_url AS vod_game_start, v.vod_url,
        regexp_extract(g.game_version, '^[0-9]+[.][0-9]+') || '.1' AS ddragon_version
      FROM games g
      JOIN teams b ON b.id = g.blue_team_id
      JOIN teams r ON r.id = g.red_team_id
      JOIN teams w ON w.id = g.winner_team_id
      LEFT JOIN media.game_vods v ON v.game_id = g.id
      WHERE g.id BETWEEN ? AND ?
      """;

  static {
    // The ten players, blue side first, top to support.
    PARTS.put(
        "players",
        """
        SELECT s.game_id, s.player_id, p.nickname, s.team_id, t.name AS team, s.side, s.role,
          s.champion, c.ddragon_key, s.win, s.kills, s.deaths, s.assists, s.gold, s.cs,
          s.damage_to_champions, s.vision_score, s.items, s.keystone, s.summoner_spells
        FROM player_game_stats s
        JOIN players p ON p.id = s.player_id
        JOIN teams t ON t.id = s.team_id
        JOIN champions c ON c.id = s.champion_id
        WHERE s.game_id BETWEEN ? AND ?
        ORDER BY s.side, list_position(['top', 'jungle', 'mid', 'adc', 'support'], s.role)
        """);
    // The 20 bans and picks, in the draft's order (a missed ban has no champion).
    PARTS.put(
        "draft",
        """
        SELECT d.game_id, d.draft_order, d.action, d.side, d.champion, c.ddragon_key, p.nickname
        FROM picks_bans d
        LEFT JOIN champions c ON c.id = d.champion_id
        LEFT JOIN players p ON p.id = d.player_id
        WHERE d.game_id BETWEEN ? AND ? ORDER BY d.draft_order
        """);
    // Kills, objectives and structures, by time.
    PARTS.put(
        "events",
        """
        SELECT e.game_id, e.game_time_seconds AS t, e.event_type, e.subtype, t.name AS team,
          e.team_id, k.nickname AS killer, v.nickname AS victim,
          (SELECT list(a.nickname ORDER BY a.nickname) FROM players a
            WHERE list_contains(e.assisting_player_ids, a.id)) AS assists,
          e.lane, e.first_blood, e.bounty_gold, e.shutdown_gold,
          e.position_x AS x, e.position_y AS y
        FROM game_events e
        LEFT JOIN teams t ON t.id = e.team_id
        LEFT JOIN players k ON k.id = e.player_id
        LEFT JOIN players v ON v.id = e.victim_player_id
        WHERE e.game_id BETWEEN ? AND ?
        ORDER BY e.game_time_seconds, e.event_type, e.rowid
        """);
    PARTS.put(
        "team_frames",
        """
        SELECT game_id, minute, team_id, gold, gold_diff FROM team_frames
        WHERE game_id BETWEEN ? AND ? ORDER BY minute, team_id
        """);
    // Each player per minute: gold, level, CS and where they were.
    PARTS.put(
        "player_frames",
        """
        SELECT f.game_id, f.minute, p.nickname, f.team_id, f.role, f.total_gold, f.level, f.cs,
          f.position_x AS x, f.position_y AS y
        FROM player_frames f JOIN players p ON p.id = f.player_id
        WHERE f.game_id BETWEEN ? AND ? ORDER BY f.minute, p.nickname
        """);
    // Every purchase, by time (the replay shows the items a player held at each moment).
    PARTS.put(
        "item_purchases",
        """
        SELECT i.game_id, i.game_time_seconds AS t, p.nickname, i.item_id, it.name_pt AS item
        FROM item_purchases i
        JOIN players p ON p.id = i.player_id
        LEFT JOIN items it ON it.id = i.item_id
        WHERE i.game_id BETWEEN ? AND ?
        ORDER BY i.game_time_seconds, p.nickname, i.rowid
        """);
  }

  private ReplayExport() {}

  /**
   * Writes the replay of every game of {@code database} into {@code directory}, which is emptied
   * first.
   *
   * @return how many games were written
   */
  public static int write(Path database, Path directory, ObjectMapper json)
      throws IOException, SQLException {
    delete(directory);
    Files.createDirectories(directory);
    Properties readOnly = new Properties();
    readOnly.setProperty(DuckDBDriver.DUCKDB_READONLY_PROPERTY, "true");
    try (Connection connection = DriverManager.getConnection("jdbc:duckdb:" + database, readOnly)) {
      List<String> ids = new ArrayList<>();
      try (var statement = connection.createStatement();
          ResultSet rs = statement.executeQuery("SELECT id FROM games ORDER BY id")) {
        while (rs.next()) {
          ids.add(rs.getString(1));
        }
      }
      for (int from = 0; from < ids.size(); from += BATCH) {
        writeBatch(
            connection, ids.subList(from, Math.min(from + BATCH, ids.size())), directory, json);
      }
      return ids.size();
    }
  }

  private static void writeBatch(
      Connection connection, List<String> ids, Path directory, ObjectMapper json)
      throws IOException, SQLException {
    Map<String, Map<String, Object>> documents = new LinkedHashMap<>();
    rows(connection, GAME, ids)
        .forEach((id, games) -> {
          Map<String, Object> document = new LinkedHashMap<>();
          Map<String, Object> game = games.getFirst();
          // As an answer names it: the site also opens a replay from a link, without an answer.
          game.put(
              "label",
              GameCatalog.label(
                  (String) game.get("blue_team"),
                  (String) game.get("red_team"),
                  (String) game.get("tournament"),
                  (String) game.get("round_name"),
                  ((Number) game.get("game_in_series")).intValue(),
                  game.get("best_of") instanceof Number n ? n.intValue() : 1,
                  Language.PORTUGUESE));
          document.put("game", game);
          documents.put(id, document);
        });
    for (Map.Entry<String, String> part : PARTS.entrySet()) {
      Map<String, List<Map<String, Object>>> rows = rows(connection, part.getValue(), ids);
      documents.forEach(
          (id, document) -> document.put(part.getKey(), rows.getOrDefault(id, List.of())));
    }
    for (String id : ids) {
      if (!GameCatalog.isGameId(id)) {
        throw new IllegalStateException("A game id that cannot name a file: " + id);
      }
      Map<String, Object> document = documents.get(id);
      if (document == null) {
        throw new IllegalStateException("Game " + id + " has no replay: a team is missing");
      }
      try (OutputStream out =
          new GZIPOutputStream(Files.newOutputStream(ReplayFiles.file(directory, id))) {
            {
              def.setLevel(Deflater.BEST_COMPRESSION);
            }
          }) {
        out.write(json.writeValueAsBytes(document));
      }
    }
  }

  /** The rows of {@code sql} for the games from the first to the last of {@code ids}, by game. */
  private static Map<String, List<Map<String, Object>>> rows(
      Connection connection, String sql, List<String> ids) throws SQLException {
    Map<String, List<Map<String, Object>>> rows = new LinkedHashMap<>();
    try (PreparedStatement statement = connection.prepareStatement(sql)) {
      statement.setString(1, ids.getFirst());
      statement.setString(2, ids.getLast());
      try (ResultSet rs = statement.executeQuery()) {
        ResultSetMetaData columns = rs.getMetaData();
        while (rs.next()) {
          Map<String, Object> row = new LinkedHashMap<>();
          for (int i = 2; i <= columns.getColumnCount(); i++) {
            row.put(columns.getColumnLabel(i), value(rs.getObject(i)));
          }
          rows.computeIfAbsent(rs.getString(1), id -> new ArrayList<>()).add(row);
        }
      }
    }
    return rows;
  }

  private static Object value(Object raw) throws SQLException {
    return switch (raw) {
      case Timestamp time -> time.toLocalDateTime().toString();
      case Array array -> Arrays.asList((Object[]) array.getArray());
      case null, default -> raw;
    };
  }

  /** Deletes a directory of replays, if there is one. */
  public static void delete(Path directory) throws IOException {
    if (!Files.exists(directory)) {
      return;
    }
    try (Stream<Path> files = Files.list(directory)) {
      files.forEach(file -> {
        try {
          Files.delete(file);
        } catch (IOException e) {
          throw new UncheckedIOException(e);
        }
      });
    }
    Files.delete(directory);
  }
}
