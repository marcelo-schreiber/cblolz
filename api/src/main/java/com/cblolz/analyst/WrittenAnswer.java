package com.cblolz.analyst;

import static com.cblolz.analyst.ReplyText.abbreviate;
import static com.cblolz.analyst.ReplyText.cut;
import static com.cblolz.analyst.ReplyText.plain;

import com.cblolz.query.QueryResult;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The LLM's reply to the answer call, held to its format whatever the model wrote: a text of at
 * most {@link #MAX_TEXT_CHARS}, or a sentence of at most {@link #MAX_INTRO_CHARS} and up to {@code
 * maxItems} items (one per row the API sends). Each field is one line (whitespace collapsed).
 * Anything else becomes {@link #FALLBACK_ANSWER}.
 *
 * @param numberRefused whether {@link NumberCheck} left the text or the list out
 */
record WrittenAnswer(String text, List<Answer.Item> items, Chart chart, boolean numberRefused) {

  private static final Logger log = LoggerFactory.getLogger(WrittenAnswer.class);

  /** A text answer: one or two sentences. */
  static final int MAX_TEXT_CHARS = 280;

  /** The sentence that says what a list is. */
  static final int MAX_INTRO_CHARS = 150;

  static final int MAX_LABEL_CHARS = 80;

  static final int MAX_VALUE_CHARS = 40;

  /**
   * When the model's answer cannot be shown: what is under it (the list, the chart or the table)
   * speaks for itself. It does not name one of them: with a chart, the table is in a closed tab.
   */
  static final String FALLBACK_ANSWER = "Veja o resultado abaixo.";

  WrittenAnswer {
    items = List.copyOf(items);
  }

  WrittenAnswer(String text, List<Answer.Item> items) {
    this(text, items, null, false);
  }

  /**
   * The reply, with its chart if that fits {@code result}. A text with a number that {@code
   * numbers} does not accept becomes the fallback sentence, and one such item takes the whole list
   * with it (half a list would pass for all of it): the table under the answer has the right
   * numbers. Checked before anything is cut, so no number is read by half.
   */
  static WrittenAnswer parse(
      String content, ObjectMapper json, int maxItems, QueryResult result, NumberCheck numbers) {
    JsonNode node = ReplyText.jsonObject(content, json);
    String text = node == null ? null : line(node.get("text"));
    List<Answer.Item> items = new ArrayList<>();
    if (node != null && node.path("items").isArray()) {
      for (JsonNode item : node.path("items")) {
        if (items.size() == maxItems) {
          break;
        }
        String label = line(item.get("label"));
        if (label == null) {
          continue;
        }
        String value = Objects.requireNonNullElse(line(item.get("value")), "");
        if (!numbers.accepts(new Answer.Item(label, value))) {
          log.info(
              "Item with a number its row does not have: {}: {}",
              abbreviate(label),
              abbreviate(value));
          return new WrittenAnswer(
              FALLBACK_ANSWER, List.of(), Chart.parse(node.get("chart"), result), true);
        }
        items.add(new Answer.Item(cut(label, MAX_LABEL_CHARS), cut(value, MAX_VALUE_CHARS)));
      }
    }
    Chart chart = node == null ? null : Chart.parse(node.get("chart"), result);
    if (text == null) {
      return new WrittenAnswer(FALLBACK_ANSWER, items, chart, false);
    }
    int maxChars = items.isEmpty() ? MAX_TEXT_CHARS : MAX_INTRO_CHARS;
    if (!numbers.accepts(text, maxChars)) {
      log.info("Answer with a number that is not in the rows: {}", abbreviate(text));
      return new WrittenAnswer(FALLBACK_ANSWER, items, chart, true);
    }
    return new WrittenAnswer(cut(text, maxChars), items, chart, false);
  }

  private static String line(JsonNode node) {
    if (node == null || !node.isTextual()) {
      return null;
    }
    String text = plain(node.asText());
    return text.isEmpty() ? null : text;
  }
}
