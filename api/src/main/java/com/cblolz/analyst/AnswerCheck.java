package com.cblolz.analyst;

import com.cblolz.query.QueryResult;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * What the model may write above the rows of one question: it gets the question too, and a question
 * can ask for anything. Numbers ({@link NumberCheck}), names and subject ({@link WordCheck}) and
 * web addresses ({@link WebAddress}) must be those of the rows. The prompt asks for the same, but a
 * prompt is not a defense.
 */
final class AnswerCheck {

  /**
   * Also inside a quoted text, where it is none: telling them apart is what an attacker plays with.
   */
  private static final Pattern COMMENT = Pattern.compile("--|/\\*");

  private final NumberCheck numbers;
  private final WordCheck words;
  private final QueryResult rows;

  /**
   * @param vocabulary {@link SqlPrompt#vocabulary}
   * @param sql its names and numbers may be in the answer; not if it has a comment, which can say
   *     anything and no limit of the validator counts (none of 521 real queries has one)
   * @param rows the rows as the model saw them, before any cell was cut to fit its prompt
   * @param shown how many of them fit in its prompt
   */
  AnswerCheck(Set<String> vocabulary, String sql, QueryResult rows, int shown) {
    String trusted = COMMENT.matcher(sql).find() ? "" : sql;
    this.numbers = new NumberCheck(trusted, rows, shown);
    this.words = new WordCheck(vocabulary, trusted, rows);
    this.rows = rows;
  }

  /** Whether the text can be shown; only its first {@code maxChars} will be. */
  boolean accepts(String text, int maxChars) {
    return numbers.accepts(text, maxChars)
        && words.accepts(text)
        && WebAddress.onlyFrom(rows, text);
  }

  /** Whether the list can be shown, all of it: half a list would pass for the whole. */
  boolean accepts(List<Answer.Item> items) {
    return items.stream()
            .allMatch(item ->
                numbers.accepts(item)
                    && WebAddress.onlyFrom(rows, item.label() + " " + item.value()))
        && words.accepts(items);
  }

  /**
   * Whether a note on how the question was read can be shown. Its numbers are not checked: it is
   * about the question, not the rows.
   */
  boolean acceptsNote(String note) {
    return words.accepts(note) && WebAddress.onlyFrom(rows, note);
  }
}
