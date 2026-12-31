package com.cblolz.analyst;

import com.cblolz.query.QueryResult;
import java.math.BigDecimal;
import java.util.List;

/**
 * The answer to one question. It is either a short text ({@code items} empty) or a list: {@code
 * answer} says what the list is and {@code items} holds up to 50 label/value pairs. When the data
 * cannot answer it, {@code sql} and {@code data} are null and {@code answer} says what is missing.
 *
 * @param heatMap where on the map the plays of the question happened, or null; {@code data} then
 *     has how many in each region
 * @param question a follow-up written in full, as it was asked to the data; null for a question
 *     that followed no other
 * @param textRefused whether the model wrote something that is not from the rows, so its text or
 *     its list was left out (for the API's counts; the response does not say it)
 */
public record Answer(
    String answer,
    List<Item> items,
    String sql,
    List<String> assumptions,
    QueryResult data,
    Usage usage,
    Chart chart,
    HeatMap heatMap,
    boolean textRefused,
    String question) {

  public Answer {
    items = List.copyOf(items);
    assumptions = List.copyOf(assumptions);
  }

  /** The answer to a question that followed no other. */
  public Answer(
      String answer,
      List<Item> items,
      String sql,
      List<String> assumptions,
      QueryResult data,
      Usage usage,
      Chart chart,
      HeatMap heatMap,
      boolean textRefused) {
    this(answer, items, sql, assumptions, data, usage, chart, heatMap, textRefused, null);
  }

  /** An answer whose text was accepted. */
  public Answer(
      String answer,
      List<Item> items,
      String sql,
      List<String> assumptions,
      QueryResult data,
      Usage usage,
      Chart chart) {
    this(answer, items, sql, assumptions, data, usage, chart, null, false);
  }

  /** An answer without a chart. */
  public Answer(
      String answer,
      List<Item> items,
      String sql,
      List<String> assumptions,
      QueryResult data,
      Usage usage) {
    this(answer, items, sql, assumptions, data, usage, null);
  }

  /** A text answer (or none). */
  public Answer(
      String answer, String sql, List<String> assumptions, QueryResult data, Usage usage) {
    this(answer, List.of(), sql, assumptions, data, usage);
  }

  /** This answer, to a follow-up that in full is {@code question}. */
  Answer to(String question) {
    return new Answer(
        answer, items, sql, assumptions, data, usage, chart, heatMap, textRefused, question);
  }

  /** One line of a list answer: a name and its number, already formatted ("46,7%"). */
  public record Item(String label, String value) {}

  /** The text and the items as lines ("1. LOUD: 12 vitórias"), or null without an answer. */
  public String fullText() {
    if (answer == null) {
      return null;
    }
    StringBuilder text = new StringBuilder(answer);
    for (int i = 0; i < items.size(); i++) {
      Item item = items.get(i);
      text.append('\n').append(i + 1).append(". ").append(item.label());
      if (!item.value().isEmpty()) {
        text.append(": ").append(item.value());
      }
    }
    return text.toString();
  }

  /**
   * What answering cost: calls, tokens, estimated US$ and time. {@code heavyQueries} counts SQL
   * attempts that ran out of memory or time (each may have cost a new worker process).
   */
  public record Usage(
      String model,
      boolean thinking,
      int llmCalls,
      int sqlAttempts,
      int heavyQueries,
      int promptTokens,
      int cachedTokens,
      int completionTokens,
      int reasoningTokens,
      BigDecimal costUsd,
      long millis) {}
}
