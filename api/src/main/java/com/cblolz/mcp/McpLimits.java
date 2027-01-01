package com.cblolz.mcp;

import com.cblolz.api.ApiProperties;
import com.cblolz.api.ClientIp;
import com.cblolz.api.RateLimiter;
import com.cblolz.query.QueryFailedException;
import com.cblolz.query.QueryFailedException.Kind;
import com.cblolz.query.QueryResult;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.TimeMeter;
import java.math.BigDecimal;
import java.net.InetAddress;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.apache.catalina.util.NetMask;

/**
 * Keeps the MCP's queries from taking the site's place: if there is not enough for both, the MCP
 * stops first. The limits that matter are on everyone together (one query at a time, so one of the
 * executor's two slots is always the site's, and a share of the worker's time), because Claude's
 * users all come from the same addresses. Those per client ({@link RateLimiter}, as on the site)
 * only keep one of them from using up everyone's.
 */
final class McpLimits {

  enum Reason {
    /** The query before it took too long. */
    BUSY,
    /** Everyone's queries together used their time of the worker. */
    EVERYONE,
    /** This client used its queries. */
    CLIENT,
    /** A recent query of this client ran out of time or memory. */
    BACKOFF,
    /** This very query ran out of time or memory a while ago. */
    SAME_QUERY
  }

  /** A query that did not run. */
  static final class Refused extends RuntimeException {

    private static final long serialVersionUID = 1L;

    private final Reason reason;
    private final Duration retryAfter;

    Refused(Reason reason, Duration retryAfter) {
      super(reason.name(), null, false, false);
      this.reason = reason;
      this.retryAfter = retryAfter;
    }

    Reason reason() {
      return reason;
    }

    Duration retryAfter() {
      return retryAfter;
    }
  }

  /** How long a query that ran out of time or memory is refused without being tried again. */
  static final Duration REMEMBER_HEAVY = Duration.ofHours(1);

  private static final int MAX_REMEMBERED = 1000;

  private final McpProperties limits;
  private final Duration longestQuery;
  private final TimeMeter time;
  private final RateLimiter clients;
  private final List<NetMask> shared;
  private final Semaphore slot = new Semaphore(1, true);

  /** In milliseconds of the worker. */
  private final Bucket work;

  /** Hashes of heavy queries and when each ran. Guarded by the slot. */
  private final Map<String, Long> heavy =
      new LinkedHashMap<>() {
        private static final long serialVersionUID = 1L;

        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Long> eldest) {
          return size() > MAX_REMEMBERED;
        }
      };

  /**
   * @param longestQuery how long a query can run before its worker is killed
   */
  McpLimits(McpProperties limits, ApiProperties api, Duration longestQuery) {
    this(limits, api, longestQuery, TimeMeter.SYSTEM_NANOTIME);
  }

  McpLimits(McpProperties limits, ApiProperties api, Duration longestQuery, TimeMeter time) {
    this.limits = limits;
    this.longestQuery = longestQuery;
    this.time = time;
    this.clients =
        new RateLimiter(
            api.withQuestions(limits.perMinute(), limits.perHour()), time, Clock.systemUTC());
    this.shared = limits.sharedNetworks().stream().map(NetMask::new).toList();
    this.work = bucket(limits.workPerMinute().toMillis(), Duration.ofMinutes(1), time);
  }

  static Bucket bucket(long capacity, Duration period, TimeMeter time) {
    return Bucket.builder()
        .withCustomTimePrecision(time)
        .addLimit(limit -> limit.capacity(capacity).refillGreedy(capacity, period))
        .build();
  }

  McpCaller caller(String ip, Map<String, Object> meta) {
    return McpCaller.of(ip, isShared(ip), meta);
  }

  private boolean isShared(String ip) {
    InetAddress address;
    try {
      address = InetAddress.ofLiteral(ip);
    } catch (IllegalArgumentException e) {
      // An IPv6 network (ClientIp): none is in the list.
      return false;
    }
    return shared.stream().anyMatch(network -> network.matches(address));
  }

  /**
   * Runs {@code query} if the limits let it, and charges it for the worker's time.
   *
   * @throws Refused if they do not; nothing ran
   */
  QueryResult run(McpCaller caller, String sql, Supplier<QueryResult> query) {
    // First of all: with one query at a time, the calls an assistant makes together wait for each
    // other instead of being refused.
    if (!acquire()) {
      throw new Refused(Reason.BUSY, Duration.ofSeconds(10));
    }
    try {
      String hash = ClientIp.hash(sql.strip().replaceAll("\\s+", " "));
      check(hash);
      List<String> keys = start(caller);
      long start = time.currentTimeNanos();
      boolean wasHeavy = false;
      try {
        return query.get();
      } catch (QueryFailedException e) {
        wasHeavy = e.kind() == Kind.TIMEOUT || e.kind() == Kind.MEMORY;
        throw e;
      } finally {
        long now = time.currentTimeNanos();
        // The rest was waiting for a worker to start (25 s at Render's 0.1 CPU), not using one.
        long cost =
            Math.clamp(Duration.ofNanos(now - start).toMillis(), 1, longestQuery.toMillis());
        if (wasHeavy) {
          cost += limits.heavyCharge().toMillis();
          heavy.put(hash, now);
        }
        // What it took is known only now: the balance may go below zero, and the next ones wait.
        work.consumeIgnoringRateLimits(cost);
        finish(keys, wasHeavy ? 1 : 0);
      }
    } finally {
      slot.release();
    }
  }

  private boolean acquire() {
    try {
      return slot.tryAcquire(limits.slotWait().toNanos(), TimeUnit.NANOSECONDS);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return false;
    }
  }

  private void check(String hash) {
    Long ran = heavy.get(hash);
    if (ran != null) {
      long left = REMEMBER_HEAVY.toNanos() - (time.currentTimeNanos() - ran);
      if (left > 0) {
        throw new Refused(Reason.SAME_QUERY, Duration.ofNanos(left));
      }
      heavy.remove(hash);
    }
    long wait = work.estimateAbilityToConsume(1).getNanosToWaitForRefill();
    if (wait > 0) {
      throw new Refused(Reason.EVERYONE, Duration.ofNanos(wait));
    }
  }

  private List<String> start(McpCaller caller) {
    List<String> started = new ArrayList<>();
    for (String key : caller.keys()) {
      RateLimiter.Refusal refusal = clients.start(key);
      if (refusal != null) {
        finish(started, 0);
        throw new Refused(
            refusal.reason() == RateLimiter.Reason.BACKOFF ? Reason.BACKOFF : Reason.CLIENT,
            refusal.retryAfter());
      }
      started.add(key);
    }
    return started;
  }

  private void finish(List<String> keys, int heavyQueries) {
    keys.forEach(key -> clients.finish(key, heavyQueries, BigDecimal.ZERO));
  }
}
