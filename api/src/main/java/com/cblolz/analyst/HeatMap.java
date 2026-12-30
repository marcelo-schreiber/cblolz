package com.cblolz.analyst;

import com.cblolz.Language;
import com.cblolz.query.QueryResult;
import com.cblolz.query.SqlExecutor;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * Where on the map something happened: how many of the SQL's rows fall in each square of a grid.
 * The SQL returns one row per play with the columns "Posição X" and "Posição Y" ({@link SqlPrompt}
 * asks for them); that can be thousands of rows, so a second query, built here around the first and
 * validated like it, counts them. The rows of the answer are then the counts by region ({@link
 * #regions}), which the writer can cite, and the browser draws the grid.
 *
 * @param size squares on each side
 * @param cells how many in each square, row by row from the map's top left
 */
public record HeatMap(int size, List<Integer> cells) {

  /** At most {@code query.max-rows}: the second query returns one row per line of the grid. */
  static final int SIZE = 48;

  /** The game's coordinates at the edges of the map's picture (as the replay's, in rift.ts). */
  private static final int MIN = -120;

  private static final int WIDTH = 14_990;
  private static final int HEIGHT = 15_100;

  /** From a base's corner to just past its inhibitor towers. */
  private static final int BASE = 5_600;

  private static final Pattern X = Pattern.compile("(?iu)(posi[cç][aã]o|position)[ _]x");
  private static final Pattern Y = Pattern.compile("(?iu)(posi[cç][aã]o|position)[ _]y");

  /** The parts of the map, as players call them. */
  enum Region {
    TOP("Rota do topo", "Top lane"),
    MID("Rota do meio", "Mid lane"),
    BOT("Rota inferior", "Bot lane"),
    BARON_RIVER("Rio, lado do Barão", "River, Baron side"),
    DRAGON_RIVER("Rio, lado do dragão", "River, dragon side"),
    BLUE_JUNGLE("Selva do lado azul", "Blue side jungle"),
    RED_JUNGLE("Selva do lado vermelho", "Red side jungle"),
    BLUE_BASE("Base do lado azul", "Blue side base"),
    RED_BASE("Base do lado vermelho", "Red side base");

    private final String portuguese;
    private final String english;

    Region(String portuguese, String english) {
      this.portuguese = portuguese;
      this.english = english;
    }

    /** The region of a spot, in the game's coordinates (the blue base is at 0, 0). */
    static Region of(double x, double y) {
      if (Math.hypot(x, y) < BASE) {
        return BLUE_BASE;
      }
      if (Math.hypot(WIDTH + MIN - x, HEIGHT + MIN - y) < BASE) {
        return RED_BASE;
      }
      // The lanes that go around run along the edges and cut the corner where they turn.
      if (x < 2_300 || y > 12_700 || y - x > 9_200) {
        return TOP;
      }
      if (y < 2_300 || x > 12_600 || x - y > 9_200) {
        return BOT;
      }
      if (Math.abs(x - y) < 1_300) {
        return MID;
      }
      if (Math.abs(x + y - 14_850) < 1_700) {
        return y > x ? BARON_RIVER : DRAGON_RIVER;
      }
      return x + y < 14_850 ? BLUE_JUNGLE : RED_JUNGLE;
    }
  }

  public HeatMap {
    cells = List.copyOf(cells);
    if (cells.size() != size * size) {
      throw new IllegalArgumentException("A grid of " + size + " with " + cells.size() + " cells");
    }
  }

  /**
   * The query that counts the rows of {@code sql} by square, or null when {@code result} (its first
   * rows) has no positions. Each of its rows is one line of the grid, its number and one count per
   * square: no list(), which {@code PlanCost} refuses over as many rows as {@code player_frames}.
   */
  static String countingSql(String sql, QueryResult result) {
    String x = column(result, X);
    String y = column(result, Y);
    if (x == null || y == null || result.rows().isEmpty()) {
      return null;
    }
    String counts =
        IntStream.range(0, SIZE)
            .mapToObj(square -> "count_if(col = " + square + ")")
            .collect(Collectors.joining(", "));
    return "SELECT line, %s FROM (SELECT %s AS line, %s AS col FROM (%s\n) AS plays"
            .formatted(counts, square(y, HEIGHT), square(x, WIDTH), bare(sql))
        // Checked here: greatest() skips a NULL, so a play without a place would count in a corner.
        + " WHERE %s IS NOT NULL AND %s IS NOT NULL) AS squares GROUP BY line".formatted(x, y);
  }

  private static String square(String column, int length) {
    return "CAST(least(%d, greatest(0, floor((%s + %d) * %d / %d))) AS INTEGER)"
        .formatted(SIZE - 1, column, -MIN, SIZE, length);
  }

  /** Without the semicolon that would end it inside the parentheses. */
  private static String bare(String sql) {
    return sql.strip().replaceAll("[;\\s]+$", "");
  }

  private static String column(QueryResult result, Pattern name) {
    return result.columns().stream()
        .filter(column -> name.matcher(column.name()).matches() && Chart.numeric(column))
        .map(column -> '"' + column.name() + '"')
        .findFirst()
        .orElse(null);
  }

  /**
   * The rows an answer with this SQL has: the counts by region when it returns positions, else its
   * own (what the evals compare).
   */
  public static QueryResult rows(SqlExecutor executor, String sql, Language language) {
    QueryResult result = executor.run(sql);
    String counting = countingSql(sql, result);
    return counting == null ? result : of(executor.run(counting)).regions(language);
  }

  /** The grid from the rows of {@link #countingSql}. */
  static HeatMap of(QueryResult counted) {
    List<Integer> cells = new ArrayList<>(Collections.nCopies(SIZE * SIZE, 0));
    for (List<Object> row : counted.rows()) {
      // The game counts up from the bottom, the picture down from the top.
      int line = SIZE - 1 - ((Number) row.get(0)).intValue();
      for (int col = 0; col < SIZE; col++) {
        cells.set(line * SIZE + col, ((Number) row.get(col + 1)).intValue());
      }
    }
    return new HeatMap(SIZE, cells);
  }

  /** How many in each region, the most first, and in all: the rows of the answer. */
  QueryResult regions(Language language) {
    Map<Region, Integer> counts = new EnumMap<>(Region.class);
    int total = 0;
    for (int i = 0; i < cells.size(); i++) {
      int count = cells.get(i);
      if (count > 0) {
        double x = MIN + (i % size + 0.5) * WIDTH / size;
        double y = MIN + (size - 1 - i / size + 0.5) * HEIGHT / size;
        counts.merge(Region.of(x, y), count, Integer::sum);
        total += count;
      }
    }
    List<List<Object>> rows = new ArrayList<>();
    int all = total;
    counts.entrySet().stream()
        .sorted(Map.Entry.comparingByValue(Comparator.reverseOrder()))
        .forEach(entry -> {
          Region region = entry.getKey();
          rows.add(row(language.pick(region.portuguese, region.english), entry.getValue(), all));
        });
    if (rows.size() > 1) {
      rows.add(row(language.pick("Mapa todo", "Whole map"), all, all));
    }
    return new QueryResult(
        List.of(
            new QueryResult.Column(language.pick("Região do mapa", "Map region"), "VARCHAR"),
            new QueryResult.Column(language.pick("Vezes", "Times"), "BIGINT"),
            new QueryResult.Column(language.pick("Parte (%)", "Share (%)"), "DECIMAL(4,1)")),
        rows,
        Set.of());
  }

  private static List<Object> row(String label, int count, int all) {
    return List.of(
        label,
        count,
        BigDecimal.valueOf(count * 100L).divide(BigDecimal.valueOf(all), 1, RoundingMode.HALF_UP));
  }
}
