package com.cblolz.transform;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.duckdb.DuckDBAppender;
import org.duckdb.DuckDBConnection;

/**
 * Writes rows into a new DuckDB file. Rows are typed ({@link Tables}): each table's definition is
 * checked against the schema itself before writing, so a misspelled, missing or retyped column
 * fails loudly. Rows go in through the DuckDB appender: a JDBC batch runs one INSERT per row, which
 * is too slow for the ~130k timeline rows.
 */
final class DuckDbWriter implements AutoCloseable {

  /**
   * The longest text a cell takes. Most names come from a wiki anyone edits, and they end up in the
   * game catalog, the prompts and the page (the longest in 2026-12 has 68).
   */
  private static final int MAX_TEXT = 80;

  /** Line breaks, control characters and what shows nothing or turns the text around. */
  private static final Pattern INVISIBLE = Pattern.compile("[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}]");

  /**
   * What a name is made of. A name also reaches the assistants that use the MCP server: without
   * colons, brackets, quotes and the like it can be no link, markup or role ("system:") for them.
   */
  private static final Pattern NAME = Pattern.compile("[\\p{L}\\p{N} .'’&!()/+_-]*");

  /** An address to open: "site.com/page". A dot alone is fine ("Pentanet.GG"). */
  private static final Pattern ADDRESS = Pattern.compile("\\.\\p{L}{2,}/");

  private final Connection connection;

  DuckDbWriter(String jdbcPath) throws SQLException {
    this.connection = DriverManager.getConnection("jdbc:duckdb:" + jdbcPath);
  }

  /** Runs a script whose statements each end with ";" at the end of a line. */
  void runScript(String resource) {
    String script;
    try (InputStream in = DuckDbWriter.class.getResourceAsStream(resource)) {
      if (in == null) {
        throw new IllegalStateException("Missing resource " + resource);
      }
      script = new String(in.readAllBytes(), UTF_8);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    StringBuilder statement = new StringBuilder();
    for (String line : script.split("\n")) {
      if (line.strip().startsWith("--")) {
        continue;
      }
      statement.append(line).append('\n');
      if (line.stripTrailing().endsWith(";")) {
        execute(statement.toString());
        statement.setLength(0);
      }
    }
    if (!statement.toString().isBlank()) {
      throw new IllegalStateException("Script " + resource + " ends without ';'");
    }
  }

  /**
   * Writes {@code rows} into {@code table}, after checking the table's definition against the
   * schema: the same columns, in the same order, with the same types.
   */
  void insert(Table table, Collection<Row> rows) {
    check(table);
    if (rows.isEmpty()) {
      return;
    }
    List<Column<?>> columns = table.columns();
    try (DuckDBAppender appender =
        connection.unwrap(DuckDBConnection.class).createAppender(table.schema(), table.name())) {
      for (Row row : rows) {
        if (row.table() != table) {
          throw new IllegalArgumentException(
              "A row of %s given for %s".formatted(row.table().name(), table.name()));
        }
        Object[] values = row.values();
        appender.beginRow();
        for (int i = 0; i < values.length; i++) {
          Object value = values[i];
          if (value instanceof String text && !isSafeSource(table, columns.get(i))) {
            value = text(text, table, columns.get(i));
          }
          append(appender, value, columns.get(i));
        }
        appender.endRow();
      }
      appender.flush();
    } catch (SQLException e) {
      throw new IllegalStateException(
          "Insert into " + table.name() + " failed: " + e.getMessage(), e);
    }
  }

  /**
   * Not the wiki's: Data Dragon's names (items have markup, a keystone is "Prototype: Omnistone")
   * and the links {@link VodLinks} writes.
   */
  private static boolean isSafeSource(Table table, Column<?> column) {
    return table == Tables.Items.TABLE
        || table == Tables.Champions.TABLE
        || table == Tables.GameVods.TABLE
        || column == Tables.PlayerGameStats.KEYSTONE;
  }

  private static String text(String text, Table table, Column<?> column) {
    String visible = INVISIBLE.matcher(text).replaceAll("");
    if (visible.length() > MAX_TEXT) {
      throw new IllegalStateException(
          "%s.%s has a text of %d characters, the most is %d: '%s...'"
              .formatted(
                  table.name(),
                  column.name(),
                  visible.length(),
                  MAX_TEXT,
                  visible.substring(0, MAX_TEXT)));
    }
    if (!NAME.matcher(visible).matches() || ADDRESS.matcher(visible).find()) {
      throw new IllegalStateException(
          "%s.%s has a text that is not a name: '%s'. Correct it on Leaguepedia, or allow it in DuckDbWriter"
              .formatted(table.name(), column.name(), visible));
    }
    return visible;
  }

  /** The table's columns must be the schema's: names, order and types. */
  void check(Table table) {
    Map<String, String> schema = columnTypes(table.schema(), table.name());
    Map<String, String> defined = new LinkedHashMap<>();
    table.columns().forEach(column -> defined.put(column.name(), column.sqlType()));
    if (!List.copyOf(schema.entrySet()).equals(List.copyOf(defined.entrySet()))) {
      throw new IllegalStateException(
          "Tables.%s does not match db/schema.sql: schema has %s, Tables has %s"
              .formatted(table.name(), schema, defined));
    }
  }

  /** Every table and view with its row count. */
  Map<String, Long> rowCounts() {
    Map<String, Long> counts = new LinkedHashMap<>();
    for (String table :
        queryStrings(
            "SELECT CASE schema_name WHEN 'main' THEN table_name"
                + " ELSE schema_name || '.' || table_name END"
                + " FROM duckdb_tables() WHERE NOT internal ORDER BY 1")) {
      counts.put(
          table,
          queryStrings("SELECT count(*) FROM " + table).stream().mapToLong(Long::parseLong).sum());
    }
    return counts;
  }

  /**
   * Adds a sentence to the end of a table's COMMENT: what only the data knows (which tournaments it
   * holds), next to what schema.sql says. The COMMENTs are half of the LLM's prompt.
   */
  void appendTableComment(Table table, String sentence) {
    List<String> current =
        queryStrings(
            "SELECT comment FROM duckdb_tables() WHERE NOT internal AND table_name = '"
                + table.name()
                + "'");
    if (current.size() != 1 || current.getFirst() == null) {
      throw new IllegalStateException("Table " + table.name() + " has no COMMENT to extend");
    }
    String comment = current.getFirst().strip() + " " + sentence.strip();
    execute("COMMENT ON TABLE " + table.name() + " IS '" + comment.replace("'", "''") + "'");
  }

  void checkpoint() {
    execute("CHECKPOINT");
  }

  @Override
  public void close() throws SQLException {
    connection.close();
  }

  /** The appender does not convert types: each value is appended as its column's type. */
  private static void append(DuckDBAppender appender, Object value, Column<?> column)
      throws SQLException {
    if (value == null) {
      appender.appendNull();
      return;
    }
    switch (column.sqlType()) {
      case "INTEGER" -> appender.append(((Integer) value).intValue());
      case "DOUBLE" -> appender.append(((Double) value).doubleValue());
      case "BOOLEAN" -> appender.append(((Boolean) value).booleanValue());
      case "VARCHAR" -> appender.append((String) value);
      case "TIMESTAMP" -> appender.append((LocalDateTime) value);
      case "DATE" -> appender.append((LocalDate) value);
      case "INTEGER[]", "VARCHAR[]" -> appender.append((List<?>) value);
      default -> throw new IllegalArgumentException("No appender for " + column);
    }
  }

  private Map<String, String> columnTypes(String schemaName, String table) {
    Map<String, String> columns = new LinkedHashMap<>();
    try (PreparedStatement query =
        connection.prepareStatement(
            "SELECT column_name, data_type FROM duckdb_columns()"
                + " WHERE schema_name = ? AND table_name = ? ORDER BY column_index")) {
      query.setString(1, schemaName);
      query.setString(2, table);
      try (ResultSet rs = query.executeQuery()) {
        while (rs.next()) {
          columns.put(rs.getString(1), rs.getString(2));
        }
      }
    } catch (SQLException e) {
      throw new IllegalStateException(e);
    }
    if (columns.isEmpty()) {
      throw new IllegalArgumentException("Unknown table " + table);
    }
    return columns;
  }

  private List<String> queryStrings(String sql) {
    List<String> values = new ArrayList<>();
    try (Statement statement = connection.createStatement();
        ResultSet rs = statement.executeQuery(sql)) {
      while (rs.next()) {
        values.add(rs.getString(1));
      }
    } catch (SQLException e) {
      throw new IllegalStateException(e);
    }
    return values;
  }

  private void execute(String sql) {
    try (Statement statement = connection.createStatement()) {
      statement.execute(sql);
    } catch (SQLException e) {
      throw new IllegalStateException("SQL failed: " + e.getMessage() + "\n" + sql, e);
    }
  }
}
