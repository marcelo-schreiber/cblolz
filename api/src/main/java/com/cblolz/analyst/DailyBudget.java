package com.cblolz.analyst;

import com.cblolz.analyst.AnalystException.Kind;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Estimated LLM spending per UTC day, for all questions together. Kept in memory: after a restart
 * the web app reads what the day already cost from the provider ({@link SpendingSeed}), and until
 * it knows, only a small part of the limit may be spent ({@link #awaitSpending}).
 *
 * <p>A call first {@linkplain #reserve reserves} its worst case (every prompt token uncached, every
 * output token used) and then {@linkplain Reservation#settle settles} what it really cost. While it
 * runs, other calls see the reservation, so calls running at the same time cannot pass the limit
 * together; and a call that never reports a cost (abandoned at the deadline, failed after the
 * provider may have billed it) is settled at its worst case instead of not at all.
 */
public final class DailyBudget {

  private static final Logger log = LoggerFactory.getLogger(DailyBudget.class);

  private final BigDecimal limitUsd;
  private final Clock clock;
  private LocalDate day;
  private BigDecimal spent = BigDecimal.ZERO;
  private BigDecimal reserved = BigDecimal.ZERO;
  private long overReservation;

  /** The limit while the day's earlier spending is unknown; null once it is known. */
  private BigDecimal untilKnownUsd;

  /** Nothing was spent before this budget (the evals and the ask command have their own). */
  public DailyBudget(BigDecimal limitUsd, Clock clock) {
    this.limitUsd = limitUsd;
    this.clock = clock;
    this.day = LocalDate.now(clock);
  }

  /**
   * Something else may have spent part of today's limit (this app before a restart): until {@link
   * #seed}, all calls together stay within {@code untilKnownUsd}. The next UTC day ends the wait
   * too: this process sees all of that day's calls.
   */
  synchronized void awaitSpending(BigDecimal untilKnownUsd) {
    this.untilKnownUsd = untilKnownUsd;
  }

  /** The day whose earlier spending is still unknown, or null. */
  synchronized LocalDate dayToSeed() {
    roll();
    return untilKnownUsd == null ? null : day;
  }

  /**
   * Adds what was spent on {@code of}, as the provider says. What this process spent meanwhile
   * stays: the provider's total may have it too, so at most {@link #awaitSpending}'s amount is
   * counted twice, and nothing is lost.
   *
   * @return whether it was used: not when {@code of} is over or its spending was already known
   */
  synchronized boolean seed(LocalDate of, BigDecimal spentUsd) {
    if (!of.equals(dayToSeed())) {
      return false;
    }
    spent = spent.add(spentUsd);
    untilKnownUsd = null;
    return true;
  }

  /**
   * Holds {@code worstUsd} of today's budget for one call.
   *
   * @throws AnalystException of kind BUDGET_EXCEEDED if the spending so far, the calls running and
   *     this one could pass the limit together; BUSY if they only pass the limit of a day whose
   *     earlier spending is still unknown
   */
  public synchronized Reservation reserve(BigDecimal worstUsd) {
    roll();
    BigDecimal total = spent.add(reserved).add(worstUsd);
    if (total.compareTo(limitUsd) > 0) {
      throw new AnalystException(
          Kind.BUDGET_EXCEEDED,
          "Daily LLM budget of US$ %s reached (spent US$ %s, running US$ %s, this call up to US$ %s)"
              .formatted(limitUsd, spent, reserved, worstUsd));
    }
    if (untilKnownUsd != null && total.compareTo(untilKnownUsd) > 0) {
      throw new AnalystException(
          Kind.BUSY,
          "Today's earlier LLM spending is not known yet: up to US$ %s until then"
              .formatted(untilKnownUsd));
    }
    reserved = reserved.add(worstUsd);
    return new Reservation(worstUsd);
  }

  /** What today's calls cost, settled ones only. */
  public synchronized BigDecimal spentToday() {
    roll();
    return spent;
  }

  /** Worst cases of the calls still running. */
  synchronized BigDecimal reservedToday() {
    return reserved;
  }

  /** Calls that cost more than they reserved since the last call of this method. */
  public synchronized long drainOverReservation() {
    long count = overReservation;
    overReservation = 0;
    return count;
  }

  /** Calls still running keep their hold on the new day, where they will be spent. */
  private void roll() {
    LocalDate today = LocalDate.now(clock);
    if (!today.equals(day)) {
      day = today;
      spent = BigDecimal.ZERO;
      untilKnownUsd = null;
    }
  }

  /** One call's hold on the budget. Settled once; later settles are ignored. */
  public final class Reservation {

    private final BigDecimal worstUsd;
    private boolean settled;

    private Reservation(BigDecimal worstUsd) {
      this.worstUsd = worstUsd;
    }

    /** The most this call may cost. */
    public BigDecimal worstUsd() {
      return worstUsd;
    }

    /**
     * Releases the hold and counts what the call cost, on the day it ends. A cost above the
     * reservation counts in full and is logged: it means the worst case is not one, and that calls
     * running together could pass the limit.
     */
    public void settle(BigDecimal actualUsd) {
      synchronized (DailyBudget.this) {
        if (settled) {
          return;
        }
        settled = true;
        roll();
        reserved = reserved.subtract(worstUsd);
        spent = spent.add(actualUsd);
        if (actualUsd.compareTo(worstUsd) <= 0) {
          return;
        }
        overReservation++;
      }
      log.warn(
          "An LLM call cost US$ {}, above the US$ {} it reserved",
          actualUsd.toPlainString(),
          worstUsd.toPlainString());
    }
  }
}
