package com.cblolz.mcp;

import io.github.bucket4j.Bucket;
import io.github.bucket4j.TimeMeter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import org.jspecify.annotations.NonNull;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ContentCachingResponseWrapper;

/**
 * Counts what {@code /mcp} sends and stops it at {@code mcp.bytes-per-day}: Render's free plan
 * suspends the whole service, the site included, when the month's traffic runs out.
 */
final class McpBytesFilter extends OncePerRequestFilter {

  /** Of an answer's headers, about. */
  static final int HEADERS = 500;

  private final Bucket bytes;

  McpBytesFilter(McpProperties limits, TimeMeter time) {
    this.bytes = McpLimits.bucket(limits.bytesPerDay().toBytes(), Duration.ofDays(1), time);
  }

  @Override
  protected void doFilterInternal(
      @NonNull HttpServletRequest request,
      @NonNull HttpServletResponse response,
      @NonNull FilterChain chain)
      throws ServletException, IOException {
    long wait = bytes.estimateAbilityToConsume(1).getNanosToWaitForRefill();
    if (wait > 0) {
      response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
      response.setHeader(
          HttpHeaders.RETRY_AFTER, String.valueOf(Duration.ofNanos(wait).toSeconds() + 1));
      response.setContentType(MediaType.APPLICATION_JSON_VALUE);
      response
          .getWriter()
          .write(
              "{\"error\":\"DAILY_LIMIT\",\"message\":\"Too much data sent. Try again later.\"}");
      return;
    }
    ContentCachingResponseWrapper sent = new ContentCachingResponseWrapper(response);
    try {
      chain.doFilter(request, sent);
    } finally {
      bytes.consumeIgnoringRateLimits(HEADERS + sent.getContentSize());
      sent.copyBodyToResponse();
    }
  }
}
