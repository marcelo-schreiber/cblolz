package com.cblolz.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.cblolz.api.ApiProperties.ClientIpSource;
import com.cblolz.query.SafeQueryExecutor;
import com.cblolz.query.SafeQueryExecutor.WorkerState;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/** BB-001: the cheap endpoints are outside the questions' limits, but not unlimited. */
class ProbeRateLimitFilterTest {

  private final AtomicLong now = new AtomicLong();

  private static ApiProperties properties(int probePerMinute, int maxTrackedIps) {
    return new ApiProperties(
        ClientIpSource.X_FORWARDED_FOR_LAST,
        5,
        30,
        new BigDecimal("0.01"),
        Duration.ofMinutes(1),
        Duration.ofHours(1),
        maxTrackedIps,
        6,
        4096,
        2,
        Duration.ofSeconds(10),
        probePerMinute,
        20);
  }

  private ProbeRateLimitFilter filter(int probePerMinute, int maxTrackedIps) {
    return new ProbeRateLimitFilter(
        properties(probePerMinute, maxTrackedIps), probePerMinute, new ObjectMapper(), now::get);
  }

  @Test
  void aClientGetsItsRequestsPerMinuteThenWaitsForTheNextMinute() {
    ProbeRateLimitFilter filter = filter(3, 100);
    for (int i = 0; i < 3; i++) {
      assertThat(filter.refusal("1.1.1.1")).isZero();
    }
    now.addAndGet(Duration.ofSeconds(20).toNanos());
    assertThat(filter.refusal("1.1.1.1")).isEqualTo(Duration.ofSeconds(40).toNanos());
    // Another client is counted on its own.
    assertThat(filter.refusal("2.2.2.2")).isZero();

    now.addAndGet(Duration.ofSeconds(40).toNanos());
    assertThat(filter.refusal("1.1.1.1")).isZero();
  }

  /** The table stays bounded: past it, new clients pass uncounted instead of being refused. */
  @Test
  void pastTheTrackedClientsNewOnesPassUncounted() {
    ProbeRateLimitFilter filter = filter(1, 2);
    assertThat(filter.refusal("1.1.1.1")).isZero();
    assertThat(filter.refusal("2.2.2.2")).isZero();
    for (int i = 0; i < 5; i++) {
      assertThat(filter.refusal("3.3.3.3")).isZero();
    }
    assertThat(filter.refusal("1.1.1.1")).isPositive();
  }

  /** WB-003: images in another site's page would use up the visitor's requests. */
  @Test
  void anotherSitesImagesAreRefusedAndNotCounted() throws Exception {
    SafeQueryExecutor executor = mock(SafeQueryExecutor.class);
    when(executor.workerState()).thenReturn(WorkerState.READY);
    MockMvc mvc =
        MockMvcBuilders.standaloneSetup(new StatusController(executor))
            .addFilters(filter(1, 100))
            .build();

    for (int i = 0; i < 3; i++) {
      mvc.perform(get("/api/status").header("Sec-Fetch-Site", "cross-site"))
          .andExpect(status().isForbidden())
          .andExpect(jsonPath("$.error").value("ORIGIN_NOT_ALLOWED"));
    }
    // The site's own call: another host too, but with its origin, which CORS has checked.
    mvc.perform(
            get("/api/status")
                .header("Sec-Fetch-Site", "cross-site")
                .header("Origin", "https://cblolz.netlify.app"))
        .andExpect(status().isOk());
  }

  @Test
  void aRefusalIsA429InTheApiFormat() throws Exception {
    SafeQueryExecutor executor = mock(SafeQueryExecutor.class);
    when(executor.workerState()).thenReturn(WorkerState.READY);
    MockMvc mvc =
        MockMvcBuilders.standaloneSetup(new StatusController(executor))
            .setControllerAdvice(new ApiExceptionHandler(Clock.systemUTC()))
            .addFilters(filter(2, 100))
            .build();

    for (int i = 0; i < 2; i++) {
      mvc.perform(get("/api/status").header("X-Forwarded-For", "9.9.9.9"))
          .andExpect(status().isOk());
    }
    mvc.perform(get("/api/status").header("X-Forwarded-For", "9.9.9.9"))
        .andExpect(status().isTooManyRequests())
        .andExpect(header().string("Retry-After", "60"))
        .andExpect(header().string("Cache-Control", "no-store"))
        .andExpect(jsonPath("$.error").value("RATE_LIMITED"))
        .andExpect(jsonPath("$.message").isString());
    // The limit is per client: the earlier entries of X-Forwarded-For do not dodge it.
    mvc.perform(get("/api/status").header("X-Forwarded-For", "6.6.6.6, 9.9.9.9"))
        .andExpect(status().isTooManyRequests());
    mvc.perform(get("/api/status").header("X-Forwarded-For", "8.8.8.8")).andExpect(status().isOk());
  }
}
