package com.cblolz.api;

import com.cblolz.analyst.AnalystException;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageConversionException;
import org.springframework.http.converter.HttpMessageNotWritableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * Every error of the API as an {@link ApiError}: a stable code in English, a Portuguese sentence
 * for the user, the right HTTP status and Retry-After where waiting helps. Never a stack trace or
 * an internal detail: those go to the log.
 */
@RestControllerAdvice
@ServesApi
class ApiExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

  static final String INTERNAL = "Erro interno. Tente de novo em instantes.";

  private final Clock clock;

  ApiExceptionHandler() {
    this(Clock.systemUTC());
  }

  ApiExceptionHandler(Clock clock) {
    this.clock = clock;
  }

  @ExceptionHandler(AnalystException.class)
  ResponseEntity<ApiError> analyst(AnalystException e) {
    return switch (e.kind()) {
      case INVALID_QUESTION -> error(HttpStatus.BAD_REQUEST, "INVALID_QUESTION", e, null);
      case BUDGET_EXCEEDED ->
          error(HttpStatus.TOO_MANY_REQUESTS, "DAILY_LIMIT", e, untilMidnight());
      case NO_VALID_SQL -> error(HttpStatus.UNPROCESSABLE_CONTENT, "NO_VALID_SQL", e, null);
      case TIMEOUT -> error(HttpStatus.GATEWAY_TIMEOUT, "TIMEOUT", e, null);
      case BUSY -> error(HttpStatus.SERVICE_UNAVAILABLE, "BUSY", e, Duration.ofSeconds(5));
      case LLM_UNAVAILABLE ->
          error(HttpStatus.SERVICE_UNAVAILABLE, "UNAVAILABLE", e, Duration.ofSeconds(30));
      case LLM_OUT_OF_CREDIT, LLM_MISCONFIGURED, DATA_UNAVAILABLE ->
          error(HttpStatus.SERVICE_UNAVAILABLE, "UNAVAILABLE", e, Duration.ofMinutes(5));
    };
  }

  @ExceptionHandler(RateLimitedException.class)
  ResponseEntity<ApiError> rateLimited(RateLimitedException e) {
    RateLimiter.Refusal refusal = e.refusal();
    return switch (refusal.reason()) {
      case LIMIT ->
          respond(
              HttpStatus.TOO_MANY_REQUESTS,
              "RATE_LIMITED",
              "Muitas perguntas seguidas. Espere um pouco e tente de novo.",
              refusal.retryAfter());
      case IN_FLIGHT ->
          respond(
              HttpStatus.TOO_MANY_REQUESTS,
              "RATE_LIMITED",
              "Espere a pergunta anterior terminar.",
              refusal.retryAfter());
      case BACKOFF ->
          respond(
              HttpStatus.TOO_MANY_REQUESTS,
              "RATE_LIMITED",
              "Sua última pergunta exigiu demais do servidor. Espere um pouco e tente de novo.",
              refusal.retryAfter());
      case SPENT ->
          respond(
              HttpStatus.TOO_MANY_REQUESTS,
              "DAILY_LIMIT",
              "Você atingiu o limite de perguntas de hoje. Tente de novo amanhã.",
              refusal.retryAfter());
    };
  }

  /**
   * A body that is not the JSON asked for. Not only HttpMessageNotReadableException: for a repeated
   * key, Jackson blames the class instead of the body, and Spring throws the parent type (BB-005).
   */
  @ExceptionHandler(HttpMessageConversionException.class)
  ResponseEntity<ApiError> unreadable(HttpMessageConversionException e) {
    if (e instanceof HttpMessageNotWritableException) {
      return unexpected(e); // Our own answer, not the body.
    }
    return respond(
        HttpStatus.BAD_REQUEST,
        "INVALID_REQUEST",
        "Envie um JSON no formato {\"question\": \"...\"}.",
        null);
  }

  @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
  ResponseEntity<ApiError> mediaType(HttpMediaTypeNotSupportedException e) {
    return respond(
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
        "INVALID_REQUEST",
        "Envie o corpo como application/json.",
        null);
  }

  @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
  ResponseEntity<ApiError> method(HttpRequestMethodNotSupportedException e) {
    return respond(HttpStatus.METHOD_NOT_ALLOWED, "METHOD_NOT_ALLOWED", "Use POST /api/ask.", null);
  }

  @ExceptionHandler(ReplayController.GameNotFoundException.class)
  ResponseEntity<ApiError> gameNotFound() {
    return respond(HttpStatus.NOT_FOUND, "NOT_FOUND", "Jogo não encontrado.", null);
  }

  @ExceptionHandler(NoResourceFoundException.class)
  ResponseEntity<ApiError> notFound(NoResourceFoundException e) {
    return respond(
        HttpStatus.NOT_FOUND, "NOT_FOUND", "Endereço inexistente. Use POST /api/ask.", null);
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<ApiError> unexpected(Exception e) {
    log.error("Unexpected error in the API", e);
    return respond(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL", INTERNAL, null);
  }

  /** {@link ProbeRateLimitFilter}'s refusal of a request that another site's page made. */
  static ResponseEntity<ApiError> anotherSite() {
    return respond(HttpStatus.FORBIDDEN, "ORIGIN_NOT_ALLOWED", ApiCors.FORBIDDEN_MESSAGE, null);
  }

  /** {@link ProbeRateLimitFilter}'s refusal. */
  static ResponseEntity<ApiError> probeLimited(Duration retryAfter) {
    return respond(
        HttpStatus.TOO_MANY_REQUESTS,
        "RATE_LIMITED",
        "Muitos pedidos seguidos. Espere um pouco.",
        retryAfter);
  }

  static ResponseEntity<ApiError> tooSlow() {
    return respond(
        HttpStatus.REQUEST_TIMEOUT,
        "INVALID_REQUEST",
        "O pedido demorou demais para chegar. Tente de novo.",
        null);
  }

  static ResponseEntity<ApiError> tooLarge() {
    return respond(
        HttpStatus.CONTENT_TOO_LARGE, "PAYLOAD_TOO_LARGE", "O pedido é grande demais.", null);
  }

  private static ResponseEntity<ApiError> error(
      HttpStatus status, String code, AnalystException e, Duration retryAfter) {
    return respond(status, code, e.userMessage(), retryAfter);
  }

  private static ResponseEntity<ApiError> respond(
      HttpStatus status, String code, String message, Duration retryAfter) {
    ResponseEntity.BodyBuilder response = ResponseEntity.status(status);
    if (retryAfter != null) {
      long seconds = Math.max(1, (retryAfter.toMillis() + 999) / 1000);
      response.header(HttpHeaders.RETRY_AFTER, String.valueOf(seconds));
    }
    return response.body(new ApiError(code, message));
  }

  /** The daily LLM budget restarts at midnight UTC. */
  private Duration untilMidnight() {
    var now = clock.instant();
    var midnight =
        LocalDate.ofInstant(now, ZoneOffset.UTC).plusDays(1).atStartOfDay(ZoneOffset.UTC);
    return Duration.between(now, midnight.toInstant());
  }
}
