package com.cblolz.analyst;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

/**
 * Talks to the real LLM provider and the real database. Off by default (no network in the normal
 * build); run with {@code ./mvnw verify -Dllm.live=true -Dit.test=AnalystLiveIT -Dtest=NoUnitTests
 * -Dsurefire.failIfNoSpecifiedTests=false -Djacoco.skip=true}. Uses the key from the environment or
 * .env and needs data/cblolz.duckdb. Spends a fraction of a cent.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
@EnabledIfSystemProperty(named = "llm.live", matches = "true")
class AnalystLiveIT {

  @Autowired private LlmProperties properties;
  @Autowired private Analyst analyst;
  @Autowired private ObjectMapper json;

  /**
   * The account endpoint takes the key and answers for the window asked for, without spending
   * credit. Prints nothing of the account.
   */
  @Test
  void theKeyIsAcceptedAndTodaysSpendingCanBeRead() throws Exception {
    DailyBudget budget = new DailyBudget(properties.dailyBudgetUsd(), Clock.systemUTC());

    BigDecimal spent =
        new SpendingSeed(properties, budget, json).spentOn(LocalDate.now(ZoneOffset.UTC));

    assertThat(spent.signum()).as("today's spending is an amount").isNotNegative();
  }

  @Test
  void answersARealQuestion() {
    Answer answer = analyst.ask("Quantos jogos a LTA South teve em 2025?");

    System.out.println("LIVE_ANSWER " + answer.answer());
    System.out.println("LIVE_SQL " + answer.sql());
    System.out.println("LIVE_USAGE " + answer.usage());
    assertThat(answer.sql()).isNotBlank();
    assertThat(answer.data().rows()).isNotEmpty();
    assertThat(answer.answer()).contains("194");
  }
}
