package com.cblolz.analyst;

import com.cblolz.query.QueryResult;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The chart the answer call may ask for (roadmap 16.1): a type and the result's columns to draw,
 * never values, so the LLM gains no free-text channel (every name it gives must be one of the
 * result's own column names, which the API already sends). The browser draws the rows the SQL
 * returned. Anything that does not fit the rows is dropped; only a line over names becomes bars.
 *
 * @param type {@code bar}, {@code line}, {@code pie} or {@code scatter}
 * @param x the column along the x axis (the names for bar and pie)
 * @param y one to three numeric columns (one for pie and scatter)
 * @param series a column whose values split the points into groups (line and scatter), or null
 */
public record Chart(String type, String x, List<String> y, String series) {

  public static final Set<String> TYPES = Set.of("bar", "line", "pie", "scatter");

  /** Columns drawn on the y axis at most. */
  static final int MAX_Y = 3;

  /** Slices of a pie at most: more is unreadable, a bar chart is the better choice then. */
  static final int MAX_PIE_SLICES = 8;

  public Chart {
    y = List.copyOf(y);
  }

  /**
   * The chart in {@code node} if it fits {@code result}; null when there is none or it does not fit
   * (an unknown type, a missing or repeated column, a non-numeric value axis, too few rows).
   */
  static Chart parse(JsonNode node, QueryResult result) {
    if (node == null || !node.isObject() || result == null) {
      return null;
    }
    String type = text(node.get("type"));
    String x = text(node.get("x"));
    String series = text(node.get("series"));
    List<String> y = new ArrayList<>();
    if (node.path("y").isArray()) {
      node.path("y").forEach(n -> y.add(text(n)));
    }
    if (type == null || x == null) {
      return null;
    }
    type = type.toLowerCase(Locale.ROOT);
    if ("line".equals(type)
        && result.columns().stream().anyMatch(c -> c.name().equals(x) && !numeric(c))) {
      // A year taken from a date is text: no axis for a line, but good names for bars.
      type = "bar";
    }
    Chart chart = new Chart(type, x, y.contains(null) ? List.of() : y, series);
    if (!chart.fits(result)) {
      return null;
    }
    // A bar per row: the browser names it with x and, when x repeats, the columns that tell the
    // rows apart (year and split), so the model's "series" says nothing more.
    return "bar".equals(chart.type) ? new Chart(chart.type, x, y, null) : chart;
  }

  private boolean fits(QueryResult result) {
    Map<String, QueryResult.Column> columns =
        result.columns().stream()
            .collect(Collectors.toMap(QueryResult.Column::name, Function.identity(), (a, b) -> a));
    if (!TYPES.contains(type) || y.isEmpty() || y.size() > MAX_Y || !columns.containsKey(x)) {
      return false;
    }
    Set<String> used = new HashSet<>(List.of(x));
    for (String column : y) {
      if (!columns.containsKey(column) || !numeric(columns.get(column)) || !used.add(column)) {
        return false;
      }
    }
    if (series != null && (!columns.containsKey(series) || !used.add(series))) {
      return false;
    }
    int rows = result.rows().size();
    return switch (type) {
      case "bar" -> rows >= 2 && (series == null || y.size() == 1);
      case "pie" -> y.size() == 1 && series == null && rows >= 2 && rows <= MAX_PIE_SLICES;
      case "line" -> rows >= 2 && numeric(columns.get(x)) && (series == null || y.size() == 1);
      case "scatter" -> rows >= 3 && y.size() == 1 && numeric(columns.get(x));
      default -> false;
    };
  }

  /** DuckDB's numeric types, as the result reports them (DECIMAL(18,3), BIGINT, DOUBLE...). */
  static boolean numeric(QueryResult.Column column) {
    String type = column.type() == null ? "" : column.type().toUpperCase(Locale.ROOT);
    return type.matches(
        "(TINYINT|SMALLINT|INTEGER|BIGINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UBIGINT|UHUGEINT"
            + "|FLOAT|REAL|DOUBLE|DECIMAL.*|NUMERIC.*)");
  }

  private static String text(JsonNode node) {
    return node == null || !node.isTextual() || node.asText().isBlank() ? null : node.asText();
  }
}
