package com.cblolz.analyst;

import com.cblolz.analyst.LlmClient.Message;
import com.cblolz.query.QueryResult;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * The call that writes the answer: the question, the assumptions, the SQL and the rows the API will
 * send, with notes on what was cut.
 */
final class AnswerPrompt {

  /** Bytes of rows shown to the LLM; the rows are halved until they fit. */
  static final int MAX_ROWS_BYTES = 8 * 1024;

  /** Characters of notes on what was cut, at most (a few short sentences). */
  static final int MAX_NOTES_CHARS = 1_000;

  /** Characters of the labels and line breaks around the parts of the prompt. */
  private static final int LABELS_CHARS = 100;

  private AnswerPrompt() {}

  /**
   * The most characters an answer prompt takes, for {@link Analyst#worstCaseQuestionUsd}: the
   * longest question, every assumption, a SQL and column names each as long as a SQL reply, the
   * rows at their byte limit and the notes. (A single row longer than the limit, or column names
   * longer than the SQL, can pass it: the question's cost cap still stops such a call.)
   */
  static int worstCaseChars(int questionChars, int sqlReplyChars) {
    return SqlPrompt.answerSystem().length()
        + questionChars
        + SqlPlan.MAX_ASSUMPTIONS * (SqlPlan.MAX_ASSUMPTION_CHARS + 2)
        + 2 * sqlReplyChars
        + MAX_ROWS_BYTES
        + MAX_NOTES_CHARS
        + LABELS_CHARS;
  }

  /**
   * How many rows fit in the prompt.
   *
   * @param maxRows rows the API sends at most ({@code query.max-rows}): the model sees as many
   */
  static int shownRows(QueryResult result, int maxRows, ObjectMapper json) {
    int shown = Math.min(result.rows().size(), maxRows);
    while (shown > 1
        && rows(result, shown, json).getBytes(StandardCharsets.UTF_8).length > MAX_ROWS_BYTES) {
      shown = shown / 2;
    }
    return shown;
  }

  private static String rows(QueryResult result, int shown, ObjectMapper json) {
    return json.valueToTree(result.rows().subList(0, shown)).toString();
  }

  /**
   * @param shown the {@link #shownRows} of {@code result}
   */
  static List<Message> messages(
      String question, SqlPlan plan, QueryResult result, int shown, ObjectMapper json) {
    ArrayNode columns = json.createArrayNode();
    result.columns().forEach(column -> columns.add(column.name()));
    List<String> notes = new ArrayList<>();
    result.truncations().forEach(t -> notes.add(QueryFeedback.note(t)));
    if (shown < result.rows().size()) {
      notes.add(
          "Aqui aparecem só as primeiras %d de %d linhas do resultado."
              .formatted(shown, result.rows().size()));
    }
    StringBuilder text = new StringBuilder(SqlPrompt.question(question)).append('\n');
    if (!plan.assumptions().isEmpty()) {
      text.append("Suposições: ").append(String.join("; ", plan.assumptions())).append('\n');
    }
    text.append("SQL executado: ").append(plan.sql()).append('\n');
    text.append("Colunas: ").append(columns).append('\n');
    text.append("Linhas: ").append(rows(result, shown, json)).append('\n');
    if (!notes.isEmpty()) {
      text.append("Notas: ").append(String.join(" ", notes)).append('\n');
    }
    return List.of(Message.system(SqlPrompt.answerSystem()), Message.user(text.toString()));
  }
}
