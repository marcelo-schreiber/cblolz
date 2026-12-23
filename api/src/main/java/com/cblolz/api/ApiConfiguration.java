package com.cblolz.api;

import com.cblolz.analyst.DailyBudget;
import com.cblolz.analyst.LlmProperties;
import com.cblolz.analyst.SpendingSeed;
import com.cblolz.query.SqlExecutor;
import com.cblolz.replay.ReplayService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.ApplicationListener;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.web.filter.CorsFilter;

/** The public API of the web app: CORS, rate limit and body size limit for {@code /api/*}. */
@Configuration(proxyBeanMethods = false)
@ServesApi
@EnableConfigurationProperties({ApiProperties.class, CorsProperties.class})
class ApiConfiguration {

  @Bean(destroyMethod = "close")
  ApiMetrics apiMetrics(DailyBudget budget) {
    return new ApiMetrics(budget);
  }

  /** Only here: the ask command and the evals have a budget of their own, from zero. */
  @Bean(destroyMethod = "close")
  SpendingSeed spendingSeed(LlmProperties properties, DailyBudget budget, ObjectMapper json) {
    return new SpendingSeed(properties, budget, json);
  }

  /** After the app is ready, so that it delays neither the start nor the health check. */
  @Bean
  ApplicationListener<ApplicationReadyEvent> startSpendingSeed(SpendingSeed seed) {
    return event -> seed.start();
  }

  @Bean
  RateLimiter rateLimiter(ApiProperties properties) {
    return new RateLimiter(properties);
  }

  /** First of all filters: every answer of the API, refusals included, carries the CORS headers. */
  @Bean
  FilterRegistrationBean<CorsFilter> apiCorsFilter(CorsProperties properties, ObjectMapper json) {
    FilterRegistrationBean<CorsFilter> registration =
        new FilterRegistrationBean<>(ApiCors.filter(properties, json));
    registration.addUrlPatterns("/api/*");
    registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
    return registration;
  }

  /**
   * The cheap read-only endpoints are outside the questions' rate limit, but not unlimited
   * (BB-001). After the CORS filter, so a refused browser call still reads the 429.
   */
  @Bean
  FilterRegistrationBean<ProbeRateLimitFilter> probeRateLimitFilter(
      ApiProperties properties, ObjectMapper json) {
    FilterRegistrationBean<ProbeRateLimitFilter> registration =
        new FilterRegistrationBean<>(new ProbeRateLimitFilter(properties, json));
    registration.addUrlPatterns("/api/status", "/actuator/health", "/actuator/health/*");
    registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 1);
    return registration;
  }

  /** The replay has no LLM cost, but each new game costs the worker six queries. */
  @Bean
  FilterRegistrationBean<ProbeRateLimitFilter> replayRateLimitFilter(
      ApiProperties properties, ObjectMapper json) {
    FilterRegistrationBean<ProbeRateLimitFilter> registration =
        new FilterRegistrationBean<>(
            new ProbeRateLimitFilter(
                properties, properties.replayPerMinute(), json, System::nanoTime));
    registration.addUrlPatterns("/api/games/*");
    registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 1);
    return registration;
  }

  /** The last 12 replays asked stay in memory (~100 KB each). */
  @Bean
  ReplayService replayService(SqlExecutor executor, ObjectMapper json) {
    return new ReplayService(executor, json, 12);
  }

  @Bean
  FilterRegistrationBean<BodySizeFilter> bodySizeFilter(
      ApiProperties properties, ObjectMapper json) {
    FilterRegistrationBean<BodySizeFilter> registration =
        new FilterRegistrationBean<>(new BodySizeFilter(properties.maxBodyBytes(), json));
    registration.addUrlPatterns("/api/*");
    return registration;
  }
}
