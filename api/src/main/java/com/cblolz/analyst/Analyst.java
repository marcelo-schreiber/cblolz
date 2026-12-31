package com.cblolz.analyst;

import com.cblolz.Language;
import com.cblolz.Sleeper;
import com.cblolz.analyst.AnalystException.Kind;
import com.cblolz.analyst.LlmClient.Message;
import com.cblolz.analyst.LlmClient.Mode;
import com.cblolz.query.QueryException;
import com.cblolz.query.QueryFailedException;
import com.cblolz.query.QueryResult;
import com.cblolz.query.SqlExecutor;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.function.BiFunction;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Answers a question, in the {@link Language} of the page: asks the LLM for SQL, runs it on the
 * safe executor, sends the error back for a correction when it fails, and asks the LLM to write the
 * answer from the rows. The code drives the loop, never the model: at most {@code max-sql-attempts}
 * SQL attempts, {@code max-llm-calls} calls, {@code question-timeout} in all, and nothing once the
 * daily budget is spent. A question that goes on from others is first written in full by one more
 * call ({@link FollowUp}). This class only drives that loop; the limits of each call are {@link
 * GuardedLlm}'s, the answer call's prompt is {@link AnswerPrompt}, and what the model writes is
 * held to its shape by {@link SqlPlan} and {@link WrittenAnswer}.
 */
public final class Analyst implements AutoCloseable {

  private static final Logger log = LoggerFactory.getLogger(Analyst.class);

  static final Duration BUSY_WAIT = Duration.ofSeconds(2);

  /**
   * Bytes per output token of a SQL reply, for the estimate of a question's worst case: the reply
   * goes back in the prompt of the next attempt, where it counts at 1 token per byte.
   */
  static final int REPLY_BYTES_PER_TOKEN = 4;

  /** The character with the most UTF-8 bytes per {@code char}, for the longest variable texts. */
  private static final String WIDE = "€";

  /** Control characters other than tab and line breaks make a question invalid. */
  private static final Pattern CONTROL = Pattern.compile("[\\p{Cc}&&[^\\t\\n\\r]]");

  private final SqlExecutor executor;
  private final LlmProperties properties;
  private final ObjectMapper json;
  private final LongSupplier nanoTime;
  private final Sleeper sleeper;
  private final GuardedLlm llm;
  private final NameCorrector names;
  private final Nicknames nicknames;
  private volatile SqlPrompt prompt;

  /** What the answer writer sees of the rows (game codes become their names). */
  private final BiFunction<QueryResult, Language, QueryResult> forWriter;

  public Analyst(
      LlmClient llm,
      SqlExecutor executor,
      LlmProperties properties,
      DailyBudget budget,
      ObjectMapper json) {
    this(llm, executor, properties, budget, json, (rows, language) -> rows);
  }

  /**
   * @param forWriter rewrites the rows for the answer call only (the API's rows, the chart and the
   *     games are read from the rows as they came)
   */
  public Analyst(
      LlmClient llm,
      SqlExecutor executor,
      LlmProperties properties,
      DailyBudget budget,
      ObjectMapper json,
      BiFunction<QueryResult, Language, QueryResult> forWriter) {
    this(llm, executor, properties, budget, json, System::nanoTime, Sleeper.system(), forWriter);
  }

  Analyst(
      LlmClient llm,
      SqlExecutor executor,
      LlmProperties properties,
      DailyBudget budget,
      ObjectMapper json,
      LongSupplier nanoTime,
      Sleeper sleeper) {
    this(llm, executor, properties, budget, json, nanoTime, sleeper, (rows, language) -> rows);
  }

  Analyst(
      LlmClient llm,
      SqlExecutor executor,
      LlmProperties properties,
      DailyBudget budget,
      ObjectMapper json,
      LongSupplier nanoTime,
      Sleeper sleeper,
      BiFunction<QueryResult, Language, QueryResult> forWriter) {
    this.forWriter = forWriter;
    this.llm = new GuardedLlm(llm, properties, budget);
    this.executor = executor;
    this.names = new NameCorrector(executor);
    this.nicknames = new Nicknames(executor);
    this.properties = properties;
    this.json = json;
    this.nanoTime = nanoTime;
    this.sleeper = sleeper;
  }

  /**
   * The answer in Portuguese.
   *
   * @throws AnalystException with a kind and a Portuguese sentence for the user
   */
  public Answer ask(String question) {
    return ask(question, List.of(), Language.PORTUGUESE, true);
  }

  /**
   * A question that may cost at most {@code costCapUsd} (what its client may still spend today): an
   * LLM call whose worst case could pass it is not made, and the question ends with
   * BUDGET_EXCEEDED.
   *
   * @param previous the questions before it in its conversation, oldest first, if it goes on from
   *     them: at most {@link FollowUp#MAX_TURNS}
   * @throws AnalystException with a kind and a Portuguese sentence for the user
   */
  public Answer ask(
      String question, List<FollowUp.Turn> previous, Language language, BigDecimal costCapUsd) {
    return ask(question, previous, language, true, costCapUsd);
  }

  /**
   * @param previous the questions before it in its conversation, or none
   * @param writeAnswer whether to make the last LLM call, which writes the answer from the rows;
   *     without it {@code answer} is null (the evals grade the SQL and its rows, not the text)
   * @throws AnalystException with a kind and a Portuguese sentence for the user
   */
  public Answer ask(
      String question, List<FollowUp.Turn> previous, Language language, boolean writeAnswer) {
    return ask(question, previous, language, writeAnswer, null);
  }

  /**
   * The most one question may cost, estimated from the limits: every SQL attempt with the longest
   * question and the previous replies at {@code sql-max-tokens} sent back, then the answer call
   * ({@link AnswerPrompt#worstCaseTokens}), each at its worst case over the model chain. The API
   * refuses a question when the client's share left today does not cover this, so a question that
   * starts can finish (PI-001). An estimate, as a reply's length in bytes is one; each call's own
   * worst case is counted on its real prompt.
   *
   * <p>In a follow-up, the call that writes it in full comes first and the others get at most
   * {@link FollowUp#MAX_CHARS} characters, or there is no such call and it is a question like any
   * other.
   *
   * @param followUp whether the question goes on from others
   * @throws AnalystException of kind DATA_UNAVAILABLE if the schema cannot be read
   */
  public BigDecimal worstCaseQuestionUsd(boolean followUp) {
    BigDecimal alone = worstCaseUsd(properties.maxQuestionLength());
    if (!followUp) {
      return alone;
    }
    int written = PromptTokens.any(WIDE.repeat(FollowUp.MAX_CHARS));
    return worstCaseUsd(FollowUp.MAX_CHARS)
        .add(properties.worstCaseCostUsd(FollowUp.worstCaseTokens(written), Mode.FOLLOW_UP))
        .max(alone);
  }

  /** The SQL attempts and the answer to a question of up to {@code questionChars}. */
  private BigDecimal worstCaseUsd(int questionChars) {
    int system = PromptTokens.system(prompt().sqlSystem());
    int question =
        PromptTokens.any(SqlPrompt.question(WIDE.repeat(questionChars), Language.ENGLISH));
    int reply = properties.sqlMaxTokens() * REPLY_BYTES_PER_TOKEN;
    int correction =
        Math.max(
            PromptTokens.any(
                SqlPrompt.sqlFailed(WIDE.repeat(SqlPrompt.MAX_FAILURE_DETAIL_CHARS + 1))),
            PromptTokens.any(SqlPrompt.invalidJson()));
    int sqlCalls = Math.min(properties.maxSqlAttempts(), properties.maxLlmCalls() - 1);
    BigDecimal total = BigDecimal.ZERO;
    for (int previous = 0; previous < sqlCalls; previous++) {
      int tokens = system + question + previous * (reply + correction);
      total = total.add(properties.worstCaseCostUsd(tokens, Mode.SQL));
    }
    return total.add(
        properties.worstCaseCostUsd(AnswerPrompt.worstCaseTokens(question, reply), Mode.ANSWER));
  }

  private Answer ask(
      String question,
      List<FollowUp.Turn> previous,
      Language language,
      boolean writeAnswer,
      BigDecimal costCapUsd) {
    if (question == null
        || question.isBlank()
        || question.strip().length() > properties.maxQuestionLength()
        || hasControls(question)) {
      throw AnalystException.invalidQuestion(properties.maxQuestionLength());
    }
    if (!FollowUp.valid(previous, properties.maxQuestionLength())) {
      throw AnalystException.invalidConversation();
    }
    QuestionRun run = new QuestionRun(nanoTime, properties, writeAnswer, costCapUsd);
    String full = question;
    try {
      full = inFull(question, previous, language, run);
      Answer answer = answer(question, full, language, writeAnswer, run);
      if (!previous.isEmpty()) {
        answer = answer.to(full);
      }
      log.info(
          "Answered with {} ({} calls, {} SQL attempts, US$ {}, {} ms): {}",
          answer.usage().model(),
          run.llmCalls,
          run.sqlAttempts,
          run.cost().toPlainString(),
          answer.usage().millis(),
          ReplyText.abbreviate(full));
      return answer;
    } catch (AnalystException e) {
      log.warn(
          "Could not answer ({}, {}, {} calls, US$ {}): {} | {}",
          e.kind(),
          run.model(),
          run.llmCalls,
          run.cost().toPlainString(),
          e.getMessage(),
          ReplyText.abbreviate(full));
      throw e.withHeavyQueries(run.heavyQueries).withCostUsd(run.cost());
    }
  }

  static boolean hasControls(String text) {
    return CONTROL.matcher(text).find();
  }

  /** The question with what it leaves to the ones before it, or as it is if it follows none. */
  private String inFull(
      String question, List<FollowUp.Turn> previous, Language language, QuestionRun run) {
    if (!FollowUp.needed(question, previous)) {
      return question;
    }
    LlmReply reply = llm.call(FollowUp.messages(question, previous, language), Mode.FOLLOW_UP, run);
    String full = FollowUp.parse(reply.content(), json);
    if (full == null) {
      // Asking "E em 2023?" by itself would answer some other question.
      throw new AnalystException(
          Kind.NO_VALID_SQL, "Not a question: " + ReplyText.abbreviate(reply.content()));
    }
    return full;
  }

  /**
   * @param typed what was typed, where a misspelled name still is; {@code question} is the one to
   *     answer
   */
  private Answer answer(
      String typed, String question, Language language, boolean writeAnswer, QuestionRun run) {
    List<Message> messages = new ArrayList<>();
    messages.add(Message.system(prompt().sqlSystem()));
    messages.add(Message.user(SqlPrompt.question(question, language) + nicknames.hint(question)));
    String lastUserMessage = Kind.NO_VALID_SQL.userMessage();
    String lastDetail = "no SQL attempt";
    for (int attempt = 1; attempt <= properties.maxSqlAttempts(); attempt++) {
      if (attempt > 1 && run.remainingNanos() <= run.answerReserveNanos) {
        // Another attempt would leave no time to write the answer (C5).
        lastDetail += " (no time left for another attempt)";
        break;
      }
      LlmReply reply = llm.call(messages, Mode.SQL, run);
      run.sqlAttempts = attempt;
      SqlPlan plan = SqlPlan.parse(reply.content(), json);
      messages.add(Message.assistant(reply.content()));
      if (plan == null) {
        lastDetail = "invalid JSON: " + ReplyText.abbreviate(reply.content());
        messages.add(Message.user(SqlPrompt.invalidJson()));
        continue;
      }
      if (plan.cannotAnswer() != null) {
        // The model's own words only reach the log: a refusal and its assumptions were a channel
        // for anything the question asked for (PI-003) and leaked the prompt (PI-007).
        log.info("Refused: {}", ReplyText.abbreviate(plan.cannotAnswer()));
        return new Answer(SqlPlan.refusal(language), null, List.of(), null, run.usage());
      }
      NameCorrector.Corrected corrected = names.correct(typed, plan.sql(), language);
      try {
        QueryResult result = withoutEmptyRow(runSql(corrected.sql(), run));
        WebAddress.check(result, executor);
        HeatMap heatMap = null;
        String counting = HeatMap.countingSql(corrected.sql(), result);
        if (counting != null) {
          heatMap = HeatMap.of(runSql(counting, run));
          result = heatMap.regions(language);
        }
        QueryResult seen = forWriter.apply(result, language);
        AnswerPrompt.Shown shown = AnswerPrompt.shown(seen, executor.maxRows(), json);
        AnswerCheck check = new AnswerCheck(corrected.sql(), seen, shown.count());
        plan = plan.checked(corrected, check);
        if (!writeAnswer) {
          return new Answer(
              null,
              List.of(),
              plan.sql(),
              plan.assumptions(),
              result,
              run.usage(),
              null,
              heatMap,
              false);
        }
        LlmReply written =
            llm.call(
                AnswerPrompt.messages(question, language, plan, seen, shown, heatMap != null),
                Mode.ANSWER,
                run);
        WrittenAnswer text =
            WrittenAnswer.parse(
                written.content(), json, executor.maxRows(), result, check, language);
        // A list longer than the result is not about its rows (PI-002). Cutting it would leave
        // half a list under a sentence that promises all of it: the table speaks instead.
        if (text.items().size() > result.rows().size()) {
          text =
              new WrittenAnswer(
                  WrittenAnswer.fallback(language), List.of(), text.chart(), text.textRefused());
        }
        return new Answer(
            text.text(),
            text.items(),
            plan.sql(),
            plan.assumptions(),
            result,
            run.usage(),
            heatMap == null ? text.chart() : null,
            heatMap,
            text.textRefused());
      } catch (QueryException e) {
        lastUserMessage = QueryFeedback.forUser(e);
        lastDetail = e.getMessage();
        if (e instanceof QueryFailedException failed
            && (failed.kind() == QueryFailedException.Kind.MEMORY
                || failed.kind() == QueryFailedException.Kind.TIMEOUT)) {
          // A query out of memory or time may have cost a new worker process (~13 s on Render),
          // and an injected prompt would just send it again: the question stops here (RT-010).
          run.heavyQueries++;
          break;
        }
        messages.add(Message.user(SqlPrompt.sqlFailed(QueryFeedback.forModel(e))));
      }
    }
    throw new AnalystException(
        Kind.NO_VALID_SQL,
        lastUserMessage,
        "No valid SQL after %d attempts; last: %s".formatted(run.sqlAttempts, lastDetail),
        null);
  }

  /**
   * Runs the SQL; BUSY is tried once more after a short wait without asking the LLM again, and
   * UNAVAILABLE stops the question.
   */
  private QueryResult runSql(String sql, QuestionRun run) {
    for (int attempt = 1; ; attempt++) {
      try {
        return executor.run(sql);
      } catch (QueryFailedException e) {
        switch (e.kind()) {
          case UNAVAILABLE ->
              throw new AnalystException(
                  Kind.DATA_UNAVAILABLE, QueryFeedback.forUser(e), e.getMessage(), e);
          case BUSY -> {
            if (attempt == 2 || run.remainingNanos() < BUSY_WAIT.toNanos()) {
              throw new AnalystException(Kind.BUSY, QueryFeedback.forUser(e), e.getMessage(), e);
            }
            sleep(BUSY_WAIT);
          }
          default -> throw e;
        }
      }
    }
  }

  /**
   * A sum over nothing, or over a column that is NULL that year, is one row of NULLs: no data, and
   * not a value to show.
   */
  private static QueryResult withoutEmptyRow(QueryResult result) {
    return result.rows().size() == 1 && result.rows().getFirst().stream().allMatch(Objects::isNull)
        ? new QueryResult(result.columns(), List.of(), result.truncations())
        : result;
  }

  private SqlPrompt prompt() {
    SqlPrompt current = prompt;
    if (current == null) {
      try {
        current = new SqlPrompt(executor.schema());
      } catch (QueryFailedException e) {
        throw new AnalystException(
            Kind.DATA_UNAVAILABLE, QueryFeedback.forUser(e), e.getMessage(), e);
      }
      prompt = current;
    }
    return current;
  }

  private void sleep(Duration duration) {
    try {
      sleeper.sleep(duration);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new AnalystException(Kind.TIMEOUT, Kind.TIMEOUT.userMessage(), "Interrupted", e);
    }
  }

  /** Stops the thread pool of LLM calls. */
  @Override
  public void close() {
    llm.close();
  }
}
