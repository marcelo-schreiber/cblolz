package com.cblolz.replay;

import com.cblolz.query.QueryResult;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Which games an answer's rows are about, so the site can open their replay: the first text column
 * whose every value is a game of the {@link GameCatalog}, and, when a column is named "segundo do
 * lance" or "second of the play" (any case or accents), the second of the play in each row. Found
 * in the rows the SQL returned, never in what the LLM wrote; the name shown is the catalog's.
 *
 * @param column the result column that holds the game ids (the site does not show it)
 * @param rows one entry per result row, in order
 */
public record AnswerGames(String column, List<Row> rows) {

  /** One row's game, and the second of the play (null for the whole game). */
  public record Row(String id, String label, Integer t, boolean vod) {}

  /** Normalized names of the column with the second of the play ({@code SqlPrompt} asks for it). */
  static final Set<String> MOMENT_COLUMNS = Set.of("segundo_do_lance", "second_of_the_play");

  /** The games of {@code result}, or null when no column holds only game ids. */
  public static AnswerGames of(QueryResult result, GameCatalog catalog) {
    if (result == null || result.rows().isEmpty()) {
      return null;
    }
    int moment = -1;
    for (int i = 0; i < result.columns().size(); i++) {
      if (MOMENT_COLUMNS.contains(normalize(result.columns().get(i).name()))) {
        moment = i;
        break;
      }
    }
    for (int i = 0; i < result.columns().size(); i++) {
      if (!"VARCHAR".equalsIgnoreCase(result.columns().get(i).type())) {
        continue;
      }
      List<Row> rows = rows(result, i, moment, catalog);
      if (rows != null) {
        return new AnswerGames(result.columns().get(i).name(), List.copyOf(rows));
      }
    }
    return null;
  }

  private static List<Row> rows(QueryResult result, int column, int moment, GameCatalog catalog) {
    List<Row> rows = new ArrayList<>(result.rows().size());
    for (List<Object> row : result.rows()) {
      if (!(row.get(column) instanceof String id)) {
        return null;
      }
      GameCatalog.Game game = catalog.find(id);
      if (game == null) {
        return null;
      }
      Integer t = null;
      if (moment >= 0
          && row.get(moment) instanceof Number n
          && n.intValue() >= 0
          && n.intValue() <= game.durationSeconds()) {
        t = n.intValue();
      }
      rows.add(new Row(game.id(), game.label(), t, game.hasVod()));
    }
    return rows;
  }

  static String normalize(String name) {
    String plain = Normalizer.normalize(name, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
    return plain.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "_").replaceAll("^_|_$", "");
  }
}
