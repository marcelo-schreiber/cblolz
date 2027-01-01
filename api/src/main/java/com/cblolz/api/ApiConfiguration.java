package com.cblolz.api;

import com.cblolz.analyst.DailyBudget;
import com.cblolz.analyst.LlmProperties;
import com.cblolz.analyst.SpendingSeed;
import com.cblolz.query.QueryProperties;
import com.cblolz.replay.ReplayFiles;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.tomcat.servlet.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.WebServerFactoryCustomizer;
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

  /** Off without the key, which the Worker of {@code feedback/} also has. */
  @Bean
  ShareTokens shareTokens(@Value("${api.share-key}") String key, ObjectMapper json) {
    return new ShareTokens(key, json);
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

  /** The replay costs a file read, but sends ~12 KB for a tiny request. */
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

  /**
   * A flood of requests that run no query; the queries have limits of their own (mcp.McpLimits).
   */
  @Bean
  @ConditionalOnBooleanProperty("mcp.enabled")
  FilterRegistrationBean<ProbeRateLimitFilter> mcpRateLimitFilter(
      ApiProperties properties,
      @Value("${mcp.requests-per-minute}") int perMinute,
      ObjectMapper json) {
    FilterRegistrationBean<ProbeRateLimitFilter> registration =
        new FilterRegistrationBean<>(
            new ProbeRateLimitFilter(properties, perMinute, json, System::nanoTime));
    registration.addUrlPatterns("/mcp");
    registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 1);
    return registration;
  }

  @Bean
  ReplayFiles replayFiles(QueryProperties query) {
    return new ReplayFiles(query.database());
  }

  /** On every path, before any filter: see {@link ChunkedBodyValve}. */
  @Bean
  WebServerFactoryCustomizer<TomcatServletWebServerFactory> refuseChunkedBodies() {
    return tomcat -> tomcat.addEngineValves(new ChunkedBodyValve());
  }

  /** On every path: the health check also reads a JSON body, if one comes. */
  @Bean
  FilterRegistrationBean<RequestBodyFilter> requestBodyFilter(
      ApiProperties properties, ObjectMapper json) {
    FilterRegistrationBean<RequestBodyFilter> registration =
        new FilterRegistrationBean<>(new RequestBodyFilter(properties, json));
    registration.addUrlPatterns("/*");
    return registration;
  }
}
