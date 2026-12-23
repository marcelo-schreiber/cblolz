package com.cblolz.analyst;

import com.cblolz.query.QueryResult;

/**
 * What the model may write above the rows of one question: it gets the question too, and a question
 * can ask for anything. Numbers ({@link NumberCheck}) and web addresses ({@link WebAddress}) must
 * be those of the rows. The prompt asks for the same, but a prompt is not a defense.
 */
final class AnswerCheck {

  private final NumberCheck numbers;
  private final QueryResult rows;

  /**
   * @param rows the rows as the model saw them, before any cell was cut to fit its prompt
   * @param shown how many of them fit in its prompt
   */
  AnswerCheck(String sql, QueryResult rows, int shown) {
    this.numbers = new NumberCheck(sql, rows, shown);
    this.rows = rows;
  }

  /** Whether the text can be shown; only its first {@code maxChars} will be. */
  boolean accepts(String text, int maxChars) {
    return numbers.accepts(text, maxChars) && WebAddress.onlyFrom(rows, text);
  }

  /** Whether an item of the list can be shown. */
  boolean accepts(Answer.Item item) {
    return numbers.accepts(item) && WebAddress.onlyFrom(rows, item.label() + " " + item.value());
  }

  /** Whether a note on how the question was read can be shown; its numbers are not of the rows. */
  boolean acceptsNote(String note) {
    return WebAddress.onlyFrom(rows, note);
  }
}
