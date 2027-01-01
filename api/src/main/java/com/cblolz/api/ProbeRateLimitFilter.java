package com.cblolz.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.function.LongSupplier;
import org.jspecify.annotations.NonNull;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * A loose per-client limit on the cheap read-only endpoints ({@code /api/status} and {@code
 * /actuator/health}), which sit outside the questions' {@link RateLimiter}: at most {@code
 * api.probe-per-minute} requests per client per fixed one-minute window. The site polls at most
 * every 2 s while the server wakes, so a real visitor never gets near it; one machine flooding them
 * (BB-001: ~400 requests a second pinned Render's 0.1 CPU) gets a short 429 instead of the full
 * Spring MVC path.
 *
 * <p>Deliberately simple: one counter per client, all forgotten when the minute turns. At most
 * {@code api.max-tracked-ips} clients are counted in a window; past that, new clients pass
 * uncounted (a many-IP flood is the platform's to absorb, and refusing everyone would be worse).
 */
final class ProbeRateLimitFilter extends OncePerRequestFilter {

  private static final long WINDOW_NANOS = Duration.ofMinutes(1).toNanos();

  private final int perMinute;
  private final int maxTrackedIps;
  private final ApiProperties.ClientIpSource clientIp;
  private final ObjectMapper json;
  private final LongSupplier nanoTime;
  private final Map<String, Integer> counts = new HashMap<>();
  private long windowStart;

  ProbeRateLimitFilter(ApiProperties properties, ObjectMapper json) {
    this(properties, properties.probePerMinute(), json, System::nanoTime);
  }

  /**
   * @param perMinute requests per client per minute (the probes', or the replays')
   */
  ProbeRateLimitFilter(
      ApiProperties properties, int perMinute, ObjectMapper json, LongSupplier nanoTime) {
    this.perMinute = perMinute;
    this.maxTrackedIps = properties.maxTrackedIps();
    this.clientIp = properties.clientIp();
    this.json = json;
    this.nanoTime = nanoTime;
    this.windowStart = nanoTime.getAsLong();
  }

  @Override
  protected void doFilterInternal(
      @NonNull HttpServletRequest request,
      @NonNull HttpServletResponse response,
      @NonNull FilterChain chain)
      throws ServletException, IOException {
    if (fromAnotherSitesPage(request)) {
      refuse(response, ApiExceptionHandler.anotherSite());
      return;
    }
    long waitNanos = refusal(ClientIp.of(request, clientIp));
    if (waitNanos == 0) {
      chain.doFilter(request, response);
      return;
    }
    refuse(response, ApiExceptionHandler.probeLimited(Duration.ofNanos(waitNanos)));
  }

  /**
   * An image or a frame in somebody else's page: the browser sends no {@code Origin} for those, so
   * CORS lets them pass, and they would use up the visitor's own limit. The site's calls always
   * have one. Not on {@code /mcp}: there it is a click on a link to it, whose 405 says what the
   * address is for, and the transport refuses any {@code Origin}.
   */
  private static boolean fromAnotherSitesPage(HttpServletRequest request) {
    return "cross-site".equals(request.getHeader("Sec-Fetch-Site"))
        && request.getHeader(HttpHeaders.ORIGIN) == null
        && !"/mcp".equals(request.getRequestURI());
  }

  private void refuse(HttpServletResponse response, ResponseEntity<ApiError> refusal)
      throws IOException {
    response.setStatus(refusal.getStatusCode().value());
    refusal
        .getHeaders()
        .forEach((name, values) -> values.forEach(v -> response.addHeader(name, v)));
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    response.setContentType("application/json");
    response.setCharacterEncoding("UTF-8");
    json.writeValue(response.getOutputStream(), refusal.getBody());
  }

  /**
   * Counts one request of {@code client}.
   *
   * @return 0 if it may go ahead, otherwise the nanoseconds until the window turns
   */
  synchronized long refusal(String client) {
    long now = nanoTime.getAsLong();
    if (now - windowStart >= WINDOW_NANOS) {
      windowStart = now;
      counts.clear();
    }
    Integer count = counts.get(client);
    if (count == null) {
      if (counts.size() < maxTrackedIps) {
        counts.put(client, 1);
      }
      return 0;
    }
    if (count >= perMinute) {
      return Math.max(1, windowStart + WINDOW_NANOS - now);
    }
    counts.put(client, count + 1);
    return 0;
  }
}
