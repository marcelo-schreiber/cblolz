package com.cblolz.api;

import com.cblolz.Language;
import com.cblolz.analyst.Answer;
import com.cblolz.analyst.Chart;
import com.cblolz.analyst.HeatMap;
import com.cblolz.analyst.QueryFeedback;
import com.cblolz.query.QueryResult;
import com.cblolz.replay.AnswerGames;
import java.util.List;

/**
 * Body of a successful {@code POST /api/ask}: a short text, or a sentence ({@code answer}) and a
 * list of {@code items}; the assumptions; and the rows. {@code data} is null when the data cannot
 * answer the question ({@code answer} then says what is missing). {@code notes} says, in the
 * answer's language, what a limit cut from the result. {@code chart} names columns of the rows to
 * draw; {@code heatMap} counts the plays by place, for the site to draw over the map; {@code games}
 * says which game each row is about (from the rows, never from the LLM), so the site can open its
 * replay. {@code question} is a follow-up written in full, as it was answered, and null for a
 * question that followed no other. {@code share} is what the site sends to share the answer ({@link
 * ShareTokens}), null when sharing is off. The SQL, cost and tokens stay on the server.
 */
public record AskResponse(
    String answer,
    List<Answer.Item> items,
    List<String> assumptions,
    Data data,
    List<String> notes,
    Chart chart,
    HeatMap heatMap,
    AnswerGames games,
    String question,
    String share) {

  /** The rows of the query, with the column names. */
  public record Data(List<String> columns, List<List<Object>> rows) {}

  static AskResponse of(Answer answer, AnswerGames games, Language language) {
    QueryResult result = answer.data();
    if (result == null) {
      return new AskResponse(
          answer.answer(),
          answer.items(),
          answer.assumptions(),
          null,
          List.of(),
          null,
          null,
          null,
          answer.question(),
          null);
    }
    return new AskResponse(
        answer.answer(),
        answer.items(),
        answer.assumptions(),
        new Data(result.columns().stream().map(QueryResult.Column::name).toList(), result.rows()),
        result.truncations().stream()
            .sorted()
            .map(cut -> QueryFeedback.note(cut, language))
            .toList(),
        answer.chart(),
        answer.heatMap(),
        games,
        answer.question(),
        null);
  }

  AskResponse withShare(String token) {
    return new AskResponse(
        answer, items, assumptions, data, notes, chart, heatMap, games, question, token);
  }
}
