package com.cblolz.analyst;

import com.cblolz.Sleeper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Tells the web app's {@link DailyBudget} what the account already spent today, so that a restart
 * (a deploy, a crash, Render's sleep) does not start the day's limit again from zero. Reads it from
 * the provider's own ledger ({@code GET /v1/account/usage}, free), in the background.
 *
 * <p>Until the provider answers, or while its answer makes no sense, the budget only allows {@code
 * llm.daily-budget-until-known-usd}: a provider without this endpoint costs little and the site
 * still answers. The tries go on, less and less often, until one works or the UTC day ends (this
 * process sees all of the next day).
 *
 * <p>The total is the whole account's: the evals CI ran today count too, which errs on the safe
 * side. The shares of each client are not restored; the global limit bounds what that costs.
 */
public final class SpendingSeed implements AutoCloseable {

  private static final Logger log = LoggerFactory.getLogger(SpendingSeed.class);

  /** One try, from the connection to the last byte of the body. */
  static final Duration TRY_TIMEOUT = Duration.ofSeconds(20);

  static final Duration FIRST_WAIT = Duration.ofSeconds(5);
  static final Duration MAX_WAIT = Duration.ofMinutes(10);

  /** The answer has the totals and one event (~1 KB). */
  static final int MAX_BODY_BYTES = 64 * 1024;

  /** The provider's answer cannot be used. The message is ours: never the body, never the key. */
  static final class UnusableAnswer extends Exception {

    private static final long serialVersionUID = 1L;

    UnusableAnswer(String message) {
      super(message);
    }
  }

  private final LlmProperties properties;
  private final DailyBudget budget;
  private final ObjectMapper json;
  private final Duration tryTimeout;
  private final Sleeper sleeper;
  private Thread thread;

  /** From here on the budget waits for the day's spending (without a key, nothing can be spent). */
  public SpendingSeed(LlmProperties properties, DailyBudget budget, ObjectMapper json) {
    this(properties, budget, json, TRY_TIMEOUT, Sleeper.system());
  }

  SpendingSeed(
      LlmProperties properties,
      DailyBudget budget,
      ObjectMapper json,
      Duration tryTimeout,
      Sleeper sleeper) {
    this.properties = properties;
    this.budget = budget;
    this.json = json;
    this.tryTimeout = tryTimeout;
    this.sleeper = sleeper;
    if (properties.configured()) {
      budget.awaitSpending(properties.dailyBudgetUntilKnownUsd());
    }
  }

  /** Starts asking the provider, in the background. */
  public synchronized void start() {
    if (thread == null && properties.configured()) {
      thread = Thread.ofVirtual().name("spending-seed").start(this::run);
    }
  }

  /** Asks until the budget knows its day. */
  void run() {
    Duration wait = FIRST_WAIT;
    for (LocalDate day = budget.dayToSeed(); day != null; day = budget.dayToSeed()) {
      try {
        BigDecimal spent = spentOn(day);
        if (budget.seed(day, spent)) {
          log.info("LLM spending of {} before this start: US$ {}", day, spent.toPlainString());
        }
        continue;
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        return;
      } catch (UnusableAnswer | TimeoutException | IOException | RuntimeException e) {
        // Only our own messages: another exception's could quote the request, with the key.
        log.warn(
            "Could not read today's LLM spending ({}): up to US$ {} until then; next try in {} s",
            e instanceof UnusableAnswer ? e.getMessage() : e.getClass().getSimpleName(),
            properties.dailyBudgetUntilKnownUsd().toPlainString(),
            wait.toSeconds());
      }
      try {
        sleeper.sleep(wait);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        return;
      }
      wait = wait.multipliedBy(2).compareTo(MAX_WAIT) < 0 ? wait.multipliedBy(2) : MAX_WAIT;
    }
  }

  /** What the account spent on models since {@code day} began (UTC), as the provider says. */
  BigDecimal spentOn(LocalDate day)
      throws UnusableAnswer, IOException, TimeoutException, InterruptedException {
    Instant from = day.atStartOfDay(ZoneOffset.UTC).toInstant();
    HttpRequest request =
        HttpRequest.newBuilder(
                URI.create(properties.baseUrl() + "/v1/account/usage?limit=1&from=" + from))
            .header("Authorization", "Bearer " + properties.apiKey())
            .build();
    HttpClient http = HttpClient.newHttpClient();
    try {
      CompletableFuture<HttpResponse<String>> call =
          http.sendAsync(request, BodyHandlers.limiting(BodyHandlers.ofString(), MAX_BODY_BYTES));
      // Not HttpRequest.timeout: it stops at the headers, and the body could trickle for ever.
      HttpResponse<String> response = call.get(tryTimeout.toNanos(), TimeUnit.NANOSECONDS);
      if (response.statusCode() != 200) {
        throw new UnusableAnswer("HTTP " + response.statusCode());
      }
      return spent(response.body(), from, json);
    } catch (ExecutionException e) {
      throw e.getCause() instanceof IOException io ? io : new IOException(e.getCause());
    } finally {
      http.shutdownNow();
    }
  }

  /**
   * {@code spend.model} (US$, what the models cost in the window), only if the answer says it is
   * for the window asked for: without one, the provider answers with the total of all time.
   */
  static BigDecimal spent(String body, Instant from, ObjectMapper json) throws UnusableAnswer {
    JsonNode spend;
    try {
      spend = json.readTree(body).path("spend");
    } catch (JsonProcessingException e) {
      throw new UnusableAnswer("not JSON");
    }
    if (!"USD".equals(spend.path("currency").asText())) {
      throw new UnusableAnswer("no spend in USD");
    }
    try {
      if (!OffsetDateTime.parse(spend.path("from").asText()).toInstant().equals(from)) {
        throw new UnusableAnswer("spend.from is another time");
      }
    } catch (DateTimeException e) {
      throw new UnusableAnswer("spend.from is not a time");
    }
    JsonNode model = spend.path("model");
    if (!model.isNumber() || !Double.isFinite(model.doubleValue()) || model.doubleValue() < 0) {
      throw new UnusableAnswer("spend.model is not an amount");
    }
    return model.decimalValue();
  }

  /** Stops asking. */
  @Override
  public synchronized void close() {
    if (thread != null) {
      thread.interrupt();
    }
  }
}
