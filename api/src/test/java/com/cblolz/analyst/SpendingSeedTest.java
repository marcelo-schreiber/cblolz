package com.cblolz.analyst;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.cblolz.Sleeper;
import com.cblolz.analyst.AnalystException.Kind;
import com.cblolz.analyst.LlmProperties.Thinking;
import com.cblolz.analyst.SpendingSeed.UnusableAnswer;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

/** The day's earlier spending, read from a local provider: no test touches the network. */
@ExtendWith(OutputCaptureExtension.class)
class SpendingSeedTest {

  private static final Instant DAY = Instant.parse("2026-12-22T00:00:00Z");

  private final ObjectMapper json = new ObjectMapper();
  private final MovableClock clock = new MovableClock("2026-12-22T15:00:00Z");
  private final DailyBudget budget = new DailyBudget(new BigDecimal("0.11"), clock);
  private final List<Duration> waits = new ArrayList<>();
  private final FakeLlmServer server;

  SpendingSeedTest() throws IOException {
    server = new FakeLlmServer();
  }

  @AfterEach
  void stop() {
    server.close();
  }

  private SpendingSeed seed(String key) {
    return seed(key, Duration.ofSeconds(10), waits::add);
  }

  private SpendingSeed seed(String key, Duration tryTimeout, Sleeper sleeper) {
    LlmProperties properties =
        LlmTestSupport.properties(
            server.baseUrl(), key, "qwen3-7-flash", Thinking.OFF, Duration.ofSeconds(5), "0.11");
    return new SpendingSeed(properties, budget, json, tryTimeout, sleeper);
  }

  private static String usage(String from, String model) {
    return "{\"spend\":{\"currency\":\"USD\",\"total\":9,\"model\":%s,\"from\":%s},\"events\":[]}"
        .formatted(model, from);
  }

  private void spend(String usd) {
    budget.reserve(new BigDecimal(usd)).settle(new BigDecimal(usd));
  }

  private void refuses(String usd, Kind kind) {
    assertThatThrownBy(() -> budget.reserve(new BigDecimal(usd)))
        .isInstanceOfSatisfying(AnalystException.class, e -> assertThat(e.kind()).isEqualTo(kind));
  }

  /** PI-011: the cap was spent, the app restarted, and the day started again from zero. */
  @Test
  void aRestartKeepsWhatTheDayAlreadySpent() {
    server.usage(usage("\"2026-12-22T00:00:00Z\"", "0.1095"));

    seed("sk-test-key").run();

    assertThat(budget.spentToday()).isEqualByComparingTo("0.1095");
    refuses("0.001", Kind.BUDGET_EXCEEDED);
    assertThat(server.usageRequests())
        .containsExactly("Bearer sk-test-key limit=1&from=2026-12-22T00:00:00Z");
    assertThat(waits).isEmpty();
  }

  @Test
  void onlyASmallPartOfTheLimitIsOpenUntilTheDayIsKnown() {
    SpendingSeed seed = seed("sk-test-key");

    spend("0.015");
    // Not the daily limit: it passes as soon as the provider answers.
    refuses("0.006", Kind.BUSY);
    refuses("0.2", Kind.BUDGET_EXCEEDED);

    server.usage(usage("\"2026-12-22T00:00:00Z\"", "0.04"));
    seed.run();

    // This process's own calls stay counted, even if the provider's total has them too.
    assertThat(budget.spentToday()).isEqualByComparingTo("0.055");
    budget.reserve(new BigDecimal("0.05"));
    refuses("0.006", Kind.BUDGET_EXCEEDED);
  }

  @Test
  void failuresAreTriedAgainLessAndLessOftenAndNeverShowTheKeyOrTheBody(CapturedOutput output) {
    for (int i = 0; i < 9; i++) {
      server.usage(new FakeLlmServer.Response(503, "secret-body", 0));
    }
    server.usage(new FakeLlmServer.Response(200, usage("\"2026-12-22T00:00:00Z\"", "0"), 3000));
    server.usage("x".repeat(SpendingSeed.MAX_BODY_BYTES + 1));
    server.usage(usage("\"2026-12-22T00:00:00.000+00:00\"", "0.03"));

    seed("sk-test-key", Duration.ofSeconds(1), waits::add).run();

    assertThat(waits.stream().map(Duration::toSeconds))
        .containsExactly(5L, 10L, 20L, 40L, 80L, 160L, 320L, 600L, 600L, 600L, 600L);
    assertThat(budget.spentToday()).isEqualByComparingTo("0.03");
    assertThat(output)
        .contains("HTTP 503", "TimeoutException", "up to US$ 0.02 until then")
        .doesNotContain("sk-test-key", "secret-body");
  }

  /** Java's own message for a header it refuses has the whole header in it. */
  @Test
  void aKeyThatCannotBeSentIsNotLogged(CapturedOutput output) {
    seed(
            "sk-test\nkey",
            Duration.ofSeconds(10),
            wait -> {
              throw new InterruptedException();
            })
        .run();

    // Interrupted while it waited: it stops, and the small limit stays.
    assertThat(Thread.interrupted()).isTrue();
    refuses("0.021", Kind.BUSY);
    assertThat(output).contains("IllegalArgumentException").doesNotContain("sk-test");
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "",
        "nonsense",
        "[]",
        "{}",
        "{\"spend\":{\"total\":1,\"model\":1,\"from\":\"2026-12-22T00:00:00Z\"}}",
        "{\"spend\":{\"currency\":\"USD\",\"from\":\"2026-12-22T00:00:00Z\"}}",
        "{\"spend\":{\"currency\":\"USD\",\"model\":0.01}}",
        "{\"spend\":{\"currency\":\"USD\",\"model\":0.01,\"from\":null}}",
        "{\"spend\":{\"currency\":\"USD\",\"model\":0.01,\"from\":\"2026-12-21T00:00:00Z\"}}",
        "{\"spend\":{\"currency\":\"USD\",\"model\":-0.01,\"from\":\"2026-12-22T00:00:00Z\"}}",
        "{\"spend\":{\"currency\":\"USD\",\"model\":\"0.01\",\"from\":\"2026-12-22T00:00:00Z\"}}",
        "{\"spend\":{\"currency\":\"USD\",\"model\":1e999,\"from\":\"2026-12-22T00:00:00Z\"}}"
      })
  void anAnswerThatMakesNoSenseIsNotUsed(String body) {
    assertThatThrownBy(() -> SpendingSeed.spent(body, DAY, json))
        .isInstanceOf(UnusableAnswer.class);
  }

  @Test
  void anAnswerThatArrivesTheNextDayIsNotUsed() {
    SpendingSeed seed = seed("sk-test-key");
    spend("0.01");
    server.onUsage(() -> clock.now = Instant.parse("2026-12-23T00:00:01Z"));
    server.usage(usage("\"2026-12-22T00:00:00Z\"", "0.1"));

    seed.run();

    // The new day began with this process running: all of it is known, and the limit is whole.
    assertThat(budget.spentToday()).isZero();
    budget.reserve(new BigDecimal("0.11"));
    assertThat(server.usageRequests()).hasSize(1);
  }

  @Test
  void withoutAKeyNothingIsAsked() {
    SpendingSeed seed = seed("");

    seed.start();
    seed.run();

    assertThat(server.usageRequests()).isEmpty();
    seed.close();
  }
}
