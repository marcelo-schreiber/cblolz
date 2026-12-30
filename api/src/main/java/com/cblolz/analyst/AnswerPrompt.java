package com.cblolz.analyst;

import com.cblolz.Language;
import com.cblolz.analyst.LlmClient.Message;
import com.cblolz.query.QueryResult;
import com.cblolz.query.QueryResult.Truncation;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/**
 * The call that writes the answer: the question, the assumptions, the SQL and the rows the API will
 * send, with notes on what was cut.
 */
final class AnswerPrompt {

  /**
   * Bytes of rows (JSON) shown to the LLM, always: the rows are halved until they fit, and if a
   * single one does not, its cells are cut (PI-010).
   */
  static final int MAX_ROWS_BYTES = 8 * 1024;

  /**
   * Bytes of column names (JSON) shown to the LLM, always. The widest table has 880; past this,
   * long names are cut and the last columns left out, with their cells.
   */
  static final int MAX_COLUMNS_BYTES = 2 * 1024;

  /** Bytes a name keeps when the names do not fit (aliases have up to 40 characters). */
  private static final int MAX_CUT_NAME_BYTES = 100;

  /**
   * Bytes any cell may keep however many there are: {@link #MAX_COLUMNS_BYTES} has room for 682
   * names, and as many cells of this size (and their commas) fit in {@link #MAX_ROWS_BYTES}.
   */
  private static final int MIN_CELL_BYTES = 8;

  /** Where something was cut. */
  static final String CUT = "…";

  /** What the rows are when the site draws a heat map. */
  private static final String HEAT_MAP =
      "As linhas já são a contagem do SQL por região do mapa, e o site desenha o mapa de calor"
          + " delas. Escreva só text (items null): onde mais acontece, quantas vezes (com a"
          + " palavra da pergunta: quem morreu tem mortes, não abates) e quanto isso é do total.";

  /** Bytes of notes on what was cut, at most (a few short sentences). */
  static final int MAX_NOTES_BYTES = 400;

  /** Bytes of the labels, separators and line breaks around the parts of the prompt. */
  private static final int LABELS_BYTES = 100;

  /**
   * What the LLM sees of a result.
   *
   * @param columns the column names, a JSON array of at most {@link #MAX_COLUMNS_BYTES}
   * @param rows the rows, a JSON array of at most {@link #MAX_ROWS_BYTES}
   * @param count how many rows those are
   * @param cut whether a name or a cell was cut, or a column left out
   */
  record Shown(String columns, String rows, int count, boolean cut) {}

  private AnswerPrompt() {}

  /**
   * The most tokens an answer prompt takes, for {@link Analyst#worstCaseQuestionUsd}: the longest
   * question, the SQL and the assumptions of one SQL reply, the names and rows at their limits and
   * the notes.
   */
  static int worstCaseTokens(int questionTokens, int sqlReplyTokens) {
    return PromptTokens.system(SqlPrompt.answerSystem(Language.ENGLISH))
        + questionTokens
        + sqlReplyTokens
        + MAX_COLUMNS_BYTES
        + MAX_ROWS_BYTES
        + MAX_NOTES_BYTES
        + LABELS_BYTES;
  }

  /**
   * As much of the result as fits in the prompt.
   *
   * @param maxRows rows the API sends at most ({@code query.max-rows}): the model sees as many
   */
  static Shown shown(QueryResult result, int maxRows, ObjectMapper json) {
    List<Object> names = new ArrayList<>();
    result.columns().forEach(column -> names.add(column.name()));
    List<List<Object>> rows = result.rows();
    boolean cut = size(names, json) > MAX_COLUMNS_BYTES;
    if (cut) {
      int kept = cutNames(names, json);
      rows = rows.stream().map(row -> firstCells(row, kept)).toList();
    }
    int count = Math.min(rows.size(), maxRows);
    while (count > 1 && size(rows.subList(0, count), json) > MAX_ROWS_BYTES) {
      count = count / 2;
    }
    rows = rows.subList(0, count);
    if (size(rows, json) > MAX_ROWS_BYTES) {
      cut = true;
      rows = List.of(cutCells(rows.getFirst(), json));
    }
    return new Shown(text(names, json), text(rows, json), count, cut);
  }

  /**
   * @param heatMap whether the rows are the counts by region of a {@link HeatMap}, not the SQL's
   */
  static List<Message> messages(
      String question,
      Language language,
      SqlPlan plan,
      QueryResult result,
      Shown shown,
      boolean heatMap) {
    Set<Truncation> truncations = EnumSet.noneOf(Truncation.class);
    truncations.addAll(result.truncations());
    if (shown.cut()) {
      truncations.add(Truncation.CELL_TEXT);
    }
    List<String> notes = new ArrayList<>();
    truncations.forEach(t -> notes.add(QueryFeedback.note(t, Language.PORTUGUESE)));
    if (shown.count() < result.rows().size()) {
      notes.add(
          "Aqui aparecem só as primeiras %d de %d linhas do resultado."
              .formatted(shown.count(), result.rows().size()));
    }
    if (heatMap) {
      notes.add(HEAT_MAP);
    }
    StringBuilder text = new StringBuilder(SqlPrompt.question(question)).append('\n');
    if (!plan.assumptions().isEmpty()) {
      text.append("Suposições: ").append(String.join("; ", plan.assumptions())).append('\n');
    }
    text.append("SQL executado: ").append(plan.sql()).append('\n');
    text.append("Colunas: ").append(shown.columns()).append('\n');
    text.append("Linhas: ").append(shown.rows()).append('\n');
    if (!notes.isEmpty()) {
      text.append("Notas: ").append(String.join(" ", notes)).append('\n');
    }
    return List.of(Message.system(SqlPrompt.answerSystem(language)), Message.user(text.toString()));
  }

  /**
   * Cuts long names and leaves out the last ones until they fit; {@link #CUT} then stands for the
   * columns left out.
   *
   * @return how many columns are still there
   */
  private static int cutNames(List<Object> names, ObjectMapper json) {
    names.replaceAll(name -> cut(name, MAX_CUT_NAME_BYTES, json));
    if (size(names, json) <= MAX_COLUMNS_BYTES) {
      return names.size();
    }
    int bytes = size(List.of(CUT), json);
    int kept = 0;
    while (bytes + size(names.get(kept), json) + 1 <= MAX_COLUMNS_BYTES) {
      bytes += size(names.get(kept), json) + 1;
      kept++;
    }
    names.subList(kept, names.size()).clear();
    names.add(CUT);
    return kept;
  }

  /** The first {@code kept} cells, and {@link #CUT} for the others. */
  private static List<Object> firstCells(List<Object> row, int kept) {
    if (row.size() <= kept) {
      return row;
    }
    List<Object> cells = new ArrayList<>(row.subList(0, kept));
    cells.add(CUT);
    return cells;
  }

  /** The row with its longest cells cut to one size, the largest that makes it fit. */
  private static List<Object> cutCells(List<Object> row, ObjectMapper json) {
    int fits = MIN_CELL_BYTES;
    int tooLarge = MAX_ROWS_BYTES;
    while (tooLarge - fits > 1) {
      int middle = (fits + tooLarge) / 2;
      if (size(List.of(cutCells(row, middle, json)), json) <= MAX_ROWS_BYTES) {
        fits = middle;
      } else {
        tooLarge = middle;
      }
    }
    return cutCells(row, fits, json);
  }

  private static List<Object> cutCells(List<Object> row, int maxBytes, ObjectMapper json) {
    List<Object> cells = new ArrayList<>(row);
    cells.replaceAll(cell -> cut(cell, maxBytes, json));
    return cells;
  }

  /**
   * The value in at most {@code maxBytes} of JSON: a text or a list keeps its start and ends in
   * {@link #CUT}; a number is never cut in half, so {@link #CUT} takes its place.
   */
  private static Object cut(Object value, int maxBytes, ObjectMapper json) {
    if (size(value, json) <= maxBytes) {
      return value;
    }
    // Quotes or brackets, the mark and, in a list, its quotes.
    return switch (value) {
      case String text -> start(text, maxBytes - 2 - PromptTokens.bytes(CUT)) + CUT;
      case List<?> list -> {
        List<Object> start = new ArrayList<>();
        int bytes = size(List.of(CUT), json);
        for (Object element : list) {
          bytes += size(element, json) + 1;
          if (bytes > maxBytes) {
            break;
          }
          start.add(element);
        }
        start.add(CUT);
        yield start;
      }
      default -> CUT;
    };
  }

  /** The first characters of {@code text}, whole ones, that take up to {@code maxBytes} in JSON. */
  private static String start(String text, int maxBytes) {
    int bytes = 0;
    int end = 0;
    while (end < text.length()) {
      int character = text.codePointAt(end);
      // As JSON escapes it: \n, \" and the like, or \ u and four digits for the other controls.
      bytes +=
          "\b\t\n\f\r\"\\".indexOf(character) >= 0
              ? 2
              : character < ' ' ? 6 : PromptTokens.bytes(Character.toString(character));
      if (bytes > maxBytes) {
        break;
      }
      end += Character.charCount(character);
    }
    return text.substring(0, end);
  }

  private static int size(Object value, ObjectMapper json) {
    return PromptTokens.bytes(text(value, json));
  }

  private static String text(Object value, ObjectMapper json) {
    return json.valueToTree(value).toString();
  }
}
