package com.cblolz.api;

import com.cblolz.analyst.Analyst;
import com.cblolz.analyst.AnalystException;
import com.cblolz.analyst.Answer;
import com.cblolz.replay.AnswerGames;
import com.cblolz.replay.GameCatalog;
import jakarta.servlet.http.HttpServletRequest;
import java.math.BigDecimal;
import java.time.Duration;
import java.util.Objects;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code POST /api/ask}: a question in, the answer, the SQL, the assumptions and the rows out.
 * Every client IP has a budget ({@link RateLimiter}); errors are {@link ApiError}s.
 */
@RestController
@ServesApi
@RequestMapping("/api")
class AskController {

  private static final Logger log = LoggerFactory.getLogger(AskController.class);

  private final Analyst analyst;
  private final RateLimiter limiter;
  private final ApiProperties properties;

  /** Questions answered at the same time, from everyone together (C2). */
  private final Semaphore slots;

  private final ApiMetrics metrics;
  private final GameCatalog games;
  private final ShareTokens tokens;

  AskController(
      Analyst analyst,
      RateLimiter limiter,
      ApiProperties properties,
      ApiMetrics metrics,
      GameCatalog games,
      ShareTokens tokens) {
    this.analyst = analyst;
    this.games = games;
    this.tokens = tokens;
    this.metrics = metrics;
    this.limiter = limiter;
    this.properties = properties;
    this.slots = new Semaphore(properties.maxConcurrentQuestions(), true);
  }

  @PostMapping(
      path = "/ask",
      consumes = MediaType.APPLICATION_JSON_VALUE,
      produces = MediaType.APPLICATION_JSON_VALUE)
  AskResponse ask(@RequestBody AskRequest body, HttpServletRequest request) {
    String ip = ClientIp.of(request, properties.clientIp());
    RateLimiter.Refusal refusal = limiter.start(ip);
    if (refusal != null) {
      log.info("POST /api/ask refused ({}) ip={}", refusal.reason(), ClientIp.hash(ip));
      metrics.count("RATE_LIMITED_" + refusal.reason());
      throw new RateLimitedException(refusal);
    }
    long start = System.nanoTime();
    int heavy = 0;
    BigDecimal cost = BigDecimal.ZERO;
    AskRequest asked = body == null ? new AskRequest(null, null, null) : body;
    boolean followUp = !asked.previous().isEmpty();
    if (followUp) {
      metrics.count("FOLLOW_UP");
    }
    String outcome = "OK";
    boolean slot = false;
    try {
      BigDecimal share = limiter.shareFor(ip, analyst.worstCaseQuestionUsd(followUp));
      slot = acquire();
      if (!slot) {
        throw new AnalystException(AnalystException.Kind.BUSY, "All question slots are busy");
      }
      Answer answer = analyst.ask(asked.question(), asked.previous(), asked.language(), share);
      heavy = answer.usage().heavyQueries();
      cost = answer.usage().costUsd();
      if (answer.textRefused()) {
        metrics.count("TEXT_REFUSED");
      }
      return tokens.sign(
          Objects.requireNonNullElse(answer.question(), asked.question()),
          asked.language(),
          AskResponse.of(answer, AnswerGames.of(answer.data(), games), asked.language()));
    } catch (AnalystException e) {
      heavy = e.heavyQueries();
      cost = e.costUsd();
      outcome = e.kind().name();
      throw e;
    } catch (RateLimitedException e) {
      outcome = "RATE_LIMITED_" + e.refusal().reason();
      throw e;
    } catch (RuntimeException e) {
      outcome = "INTERNAL";
      throw e;
    } finally {
      metrics.count(outcome);
      metrics.count("HEAVY_QUERY", heavy);
      if (slot) {
        slots.release();
      }
      limiter.finish(ip, heavy, cost);
      log.info(
          "POST /api/ask {} ip={} heavy={} ms={}",
          outcome,
          ClientIp.hash(ip),
          heavy,
          Duration.ofNanos(System.nanoTime() - start).toMillis());
    }
  }

  private boolean acquire() {
    try {
      return slots.tryAcquire(properties.questionWait().toNanos(), TimeUnit.NANOSECONDS);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return false;
    }
  }
}
