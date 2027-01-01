package com.cblolz.mcp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import com.cblolz.analyst.DailyBudget;
import com.cblolz.api.ApiMetrics;
import com.cblolz.api.ApiProperties;
import com.cblolz.mcp.McpLimits.Reason;
import com.cblolz.mcp.McpLimits.Refused;
import com.cblolz.query.QueryFailedException;
import com.cblolz.query.QueryFailedException.Kind;
import com.cblolz.query.QueryProblem;
import com.cblolz.query.QueryProblem.Code;
import com.cblolz.query.QueryResult;
import io.github.bucket4j.TimeMeter;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.util.unit.DataSize;

class McpLimitsTest {

  private static final String CLAUDE = "160.79.104.10";

  /** Time the test moves. */
  private static final class FakeTime implements TimeMeter {
    volatile long nanos = 1_000_000_000L;

    @Override
    public long currentTimeNanos() {
      return nanos;
    }

    @Override
    public boolean isWallClockBased() {
      return false;
    }

    void advance(Duration duration) {
      nanos += duration.toNanos();
    }
  }

  private static final McpProperties LIMITS =
      new McpProperties(
          true,
          "https://site.example",
          3,
          200,
          Duration.ofMillis(50),
          Duration.ofSeconds(12),
          Duration.ofSeconds(15),
          DataSize.ofKilobytes(32),
          DataSize.ofKilobytes(10),
          List.of("160.79.104.0/21", "153.61.208.0/20"));

  private static final ApiProperties API =
      new ApiProperties(
          ApiProperties.ClientIpSource.REMOTE_ADDR,
          5,
          30,
          new BigDecimal("0.01"),
          Duration.ofMinutes(1),
          Duration.ofHours(1),
          100,
          6,
          8192,
          2,
          Duration.ofSeconds(10),
          120,
          20);

  private final FakeTime time = new FakeTime();
  private final McpLimits limits = new McpLimits(LIMITS, API, Duration.ofSeconds(7), time);
  private int queries;

  private Supplier<QueryResult> taking(Duration duration) {
    return () -> {
      time.advance(duration);
      return new QueryResult(List.of(), List.of(), Set.of());
    };
  }

  /** Runs a quick query, always another one. */
  private Refused ask(String ip, String subject) {
    return ask(ip, subject, "SELECT " + queries++, taking(Duration.ofMillis(10)));
  }

  private Refused ask(String ip, String subject, String sql, Supplier<QueryResult> query) {
    Map<String, Object> meta = subject == null ? null : Map.of("openai/subject", subject);
    return catchThrowableOfType(
        Refused.class,
        () -> {
          try {
            limits.run(limits.caller(ip, meta), sql, query);
          } catch (QueryFailedException e) {
            // The query's own failure.
          }
        });
  }

  private static Supplier<QueryResult> failing(Kind kind) {
    return () -> {
      throw new QueryFailedException(kind, QueryProblem.of(Code.MEMORY), null);
    };
  }

  @Test
  void everyoneTogetherGetsAShareOfTheWorker() {
    assertThat(ask(CLAUDE, null, "SELECT 1", taking(Duration.ofSeconds(7)))).isNull();
    assertThat(ask(CLAUDE, null, "SELECT 2", taking(Duration.ofSeconds(7)))).isNull();

    // 14 s spent, of 12 s saved plus what came back meanwhile: everybody waits until it is paid.
    Refused other = ask("10.0.0.1", null);
    assertThat(other.reason()).isEqualTo(Reason.EVERYONE);

    time.advance(other.retryAfter());
    assertThat(ask("10.0.0.1", null)).isNull();
  }

  /** After a deploy the first query waits for the worker: the next ones must not pay for it. */
  @Test
  void waitingForAWorkerToStartIsNotCharged() {
    assertThat(ask(CLAUDE, null, "SELECT 1", taking(Duration.ofSeconds(25)))).isNull();
    assertThat(ask(CLAUDE, null)).isNull();
  }

  @Test
  void aHeavyQueryCostsMoreAndIsNotTriedAgain() {
    assertThat(ask(CLAUDE, null, "SELECT  bomb", failing(Kind.MEMORY))).isNull();

    assertThat(ask(CLAUDE, null).reason()).isEqualTo(Reason.EVERYONE);
    time.advance(Duration.ofMinutes(2));
    // The others at Claude's addresses go on; only the same query does not.
    assertThat(ask(CLAUDE, null)).isNull();
    assertThat(ask(CLAUDE, null, "SELECT\nbomb ", failing(Kind.MEMORY)).reason())
        .isEqualTo(Reason.SAME_QUERY);
    time.advance(McpLimits.REMEMBER_HEAVY);
    assertThat(ask(CLAUDE, null, "SELECT bomb", taking(Duration.ofMillis(1)))).isNull();
  }

  @Test
  void aClientHasItsOwnLimitsExceptAtSharedAddresses() {
    for (int i = 0; i < 3; i++) {
      assertThat(ask("10.0.0.1", null)).isNull();
      assertThat(ask(CLAUDE, null)).isNull();
    }
    assertThat(ask("10.0.0.1", null).reason()).isEqualTo(Reason.CLIENT);
    assertThat(ask("10.0.0.2", null)).isNull();
    assertThat(ask(CLAUDE, null)).isNull();

    assertThat(ask("10.0.0.3", null, "SELECT bomb", failing(Kind.TIMEOUT))).isNull();
    time.advance(Duration.ofSeconds(50));
    assertThat(ask("10.0.0.3", null).reason()).isEqualTo(Reason.BACKOFF);
  }

  /**
   * ChatGPT's id follows a person across its addresses, and lifts no limit: anyone can write it.
   */
  @Test
  void aSubjectOnlyAddsALimit() {
    for (int i = 0; i < 3; i++) {
      assertThat(ask("10.0.1." + i, "person")).isNull();
    }
    assertThat(ask("10.0.1.9", "person").reason()).isEqualTo(Reason.CLIENT);

    for (int i = 0; i < 3; i++) {
      assertThat(ask("10.0.2.1", "forged" + i)).isNull();
    }
    assertThat(ask("10.0.2.1", "forged9").reason()).isEqualTo(Reason.CLIENT);
  }

  @Test
  void oneQueryAtATimeAndTheSlotComesBackAfterAFailure() throws Exception {
    CountDownLatch running = new CountDownLatch(1);
    CountDownLatch end = new CountDownLatch(1);
    Thread slow =
        Thread.ofVirtual()
            .start(() ->
                ask(
                    CLAUDE,
                    null,
                    "SELECT 1",
                    () -> {
                      running.countDown();
                      try {
                        end.await();
                      } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                      }
                      return failing(Kind.ERROR).get();
                    }));
    running.await();
    assertThat(ask("10.0.0.1", null).reason()).isEqualTo(Reason.BUSY);
    end.countDown();
    slow.join();
    assertThat(ask("10.0.0.1", null)).isNull();
  }

  @Test
  void theDaysBytesRunOutAndComeBack() throws Exception {
    McpBytesFilter filter = new McpBytesFilter(LIMITS, time);
    assertThat(send(filter, 10_000).getContentAsByteArray()).hasSize(10_000);

    MockHttpServletResponse refused = send(filter, 1);
    assertThat(refused.getStatus()).isEqualTo(429);
    int wait = Integer.parseInt(refused.getHeader("Retry-After"));

    time.advance(Duration.ofSeconds(wait));
    assertThat(send(filter, 1).getStatus()).isEqualTo(200);
  }

  private static MockHttpServletResponse send(McpBytesFilter filter, int size) throws Exception {
    MockHttpServletResponse response = new MockHttpServletResponse();
    filter.doFilter(
        new MockHttpServletRequest("POST", "/mcp"),
        response,
        new MockFilterChain(
            new jakarta.servlet.http.HttpServlet() {
              private static final long serialVersionUID = 1L;

              @Override
              protected void service(
                  jakarta.servlet.http.HttpServletRequest request,
                  jakarta.servlet.http.HttpServletResponse out)
                  throws java.io.IOException {
                out.getOutputStream().write(new byte[size]);
              }
            }));
    return response;
  }

  @Test
  void usageCountsConversationsAndPeopleWithoutSayingWho() {
    ApiMetrics metrics = new ApiMetrics(new DailyBudget(BigDecimal.ONE, Clock.systemUTC()));
    try (metrics) {
      McpUsage usage = new McpUsage(metrics, Clock.systemUTC());
      for (String person : new String[] {"ana", "ana", "bia"}) {
        usage.conversation(limits.caller("10.0.0.1", Map.of("openai/subject", person)));
      }
      usage.conversation(limits.caller(CLAUDE, null));
      usage.query("OK");

      assertThat(metrics.drain())
          .isEqualTo(
              Map.of(
                  "MCP_CHAT_CHATGPT",
                  3L,
                  "MCP_CHATGPT_PERSON",
                  2L,
                  "MCP_CHAT_CLAUDE",
                  1L,
                  "MCP_QUERY_OK",
                  1L));
    }
  }
}
