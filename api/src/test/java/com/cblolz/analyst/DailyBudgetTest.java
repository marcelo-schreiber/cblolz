package com.cblolz.analyst;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.cblolz.analyst.AnalystException.Kind;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;

class DailyBudgetTest {

  @Test
  void refusesOnceTheDayReachesTheLimitAndStartsAgainTheNextDay() {
    MovableClock clock = new MovableClock("2026-12-09T23:00:00Z");
    DailyBudget budget = new DailyBudget(new BigDecimal("0.11"), clock);

    budget.reserve(new BigDecimal("0.06")).settle(new BigDecimal("0.06"));
    budget.reserve(new BigDecimal("0.05")).settle(new BigDecimal("0.05"));
    assertThat(budget.spentToday()).isEqualByComparingTo("0.11");
    assertThatThrownBy(() -> budget.reserve(new BigDecimal("0.0001")))
        .isInstanceOfSatisfying(
            AnalystException.class,
            e -> {
              assertThat(e.kind()).isEqualTo(Kind.BUDGET_EXCEEDED);
              assertThat(e.getMessage()).contains("0.11");
            });

    clock.now = Instant.parse("2026-12-10T00:00:01Z");
    budget.reserve(new BigDecimal("0.0001"));
    assertThat(budget.spentToday()).isZero();
  }

  @Test
  void callsRunningAtTheSameTimeCannotPassTheLimitTogether() {
    DailyBudget budget =
        new DailyBudget(new BigDecimal("0.10"), new MovableClock("2026-12-09T23:00:00Z"));

    DailyBudget.Reservation first = budget.reserve(new BigDecimal("0.06"));
    // Nothing is spent yet, but the first call may still cost 0.06.
    assertThatThrownBy(() -> budget.reserve(new BigDecimal("0.06")))
        .isInstanceOfSatisfying(
            AnalystException.class, e -> assertThat(e.kind()).isEqualTo(Kind.BUDGET_EXCEEDED));
    assertThat(budget.reservedToday()).isEqualByComparingTo("0.06");

    first.settle(new BigDecimal("0.01"));
    assertThat(budget.reservedToday()).isZero();
    assertThat(budget.spentToday()).isEqualByComparingTo("0.01");
    budget.reserve(new BigDecimal("0.06"));
  }

  @Test
  void aReservationIsSettledOnce() {
    DailyBudget budget =
        new DailyBudget(new BigDecimal("0.10"), new MovableClock("2026-12-09T23:00:00Z"));
    DailyBudget.Reservation call = budget.reserve(new BigDecimal("0.02"));

    call.settle(new BigDecimal("0.02"));
    call.settle(new BigDecimal("0.02"));

    assertThat(budget.spentToday()).isEqualByComparingTo("0.02");
    assertThat(budget.reservedToday()).isZero();
  }

  @Test
  void aCallThatCrossesMidnightIsSpentOnTheNewDay() {
    MovableClock clock = new MovableClock("2026-12-09T23:00:00Z");
    DailyBudget budget = new DailyBudget(new BigDecimal("0.10"), clock);
    DailyBudget.Reservation call = budget.reserve(new BigDecimal("0.05"));

    clock.now = Instant.parse("2026-12-10T00:00:01Z");
    call.settle(new BigDecimal("0.01"));

    assertThat(budget.spentToday()).isEqualByComparingTo("0.01");
    assertThat(budget.reservedToday()).isZero();
  }

  /** Its cost will be the new day's: the calls that start there must see it. */
  @Test
  void aCallStillRunningAtMidnightHoldsTheNewDaysBudget() {
    MovableClock clock = new MovableClock("2026-12-09T23:00:00Z");
    DailyBudget budget = new DailyBudget(new BigDecimal("0.10"), clock);
    budget.reserve(new BigDecimal("0.05"));

    clock.now = Instant.parse("2026-12-10T00:00:01Z");

    assertThatThrownBy(() -> budget.reserve(new BigDecimal("0.06")))
        .isInstanceOf(AnalystException.class);
    budget.reserve(new BigDecimal("0.05"));
  }

  /** Every call at once, each costing its whole reservation. */
  @Test
  void parallelCallsAtTheEdgeNeverPassTheLimit() throws Exception {
    DailyBudget budget =
        new DailyBudget(new BigDecimal("0.11"), new MovableClock("2026-12-09T23:00:00Z"));
    budget.reserve(new BigDecimal("0.10")).settle(new BigDecimal("0.10"));
    BigDecimal worst = new BigDecimal("0.003");
    int made = 0;
    try (ExecutorService calls = Executors.newVirtualThreadPerTaskExecutor()) {
      List<Future<Boolean>> results = new ArrayList<>();
      for (int i = 0; i < 200; i++) {
        results.add(
            calls.submit(() -> {
              try {
                DailyBudget.Reservation call = budget.reserve(worst);
                Thread.sleep(1);
                call.settle(worst);
                return true;
              } catch (AnalystException e) {
                return false;
              }
            }));
      }
      for (Future<Boolean> result : results) {
        made += result.get() ? 1 : 0;
      }
    }

    assertThat(made).isEqualTo(3);
    assertThat(budget.spentToday()).isEqualByComparingTo("0.109");
    assertThat(budget.reservedToday()).isZero();
    assertThat(budget.drainOverReservation()).isZero();
  }

  /** PI-006: the limit then passes by what the reservations missed, seen and never forgotten. */
  @Test
  void aCostAboveTheReservationCountsInFullAndIsReported() {
    DailyBudget budget =
        new DailyBudget(new BigDecimal("0.11"), new MovableClock("2026-12-09T23:00:00Z"));
    budget.reserve(new BigDecimal("0.10")).settle(new BigDecimal("0.10"));
    DailyBudget.Reservation first = budget.reserve(new BigDecimal("0.005"));
    DailyBudget.Reservation second = budget.reserve(new BigDecimal("0.005"));

    first.settle(new BigDecimal("0.008"));
    second.settle(new BigDecimal("0.008"));

    assertThat(budget.spentToday()).isEqualByComparingTo("0.116");
    assertThatThrownBy(() -> budget.reserve(new BigDecimal("0.0001")))
        .isInstanceOfSatisfying(
            AnalystException.class, e -> assertThat(e.kind()).isEqualTo(Kind.BUDGET_EXCEEDED));
    assertThat(budget.drainOverReservation()).isEqualTo(2);
    assertThat(budget.drainOverReservation()).isZero();
  }
}
