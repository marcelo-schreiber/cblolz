package com.cblolz.analyst;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.query.QueryResult;
import java.time.Duration;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** The sentences are real answers of the evals, or attacks of the red team, with their rows. */
class NumberCheckTest {

  private static final int ALL = 280;

  private static final String SQL =
      "SELECT x FROM games WHERE year = 2026 AND split = 1 AND t < 900 AND gold >= 5000 LIMIT 3";

  private static NumberCheck check(List<?>... rows) {
    return new NumberCheck(
        SQL,
        new QueryResult(
            List.of(), Arrays.stream(rows).map(List::<Object>copyOf).toList(), Set.of()),
        rows.length);
  }

  private static Answer.Item item(String label, String value) {
    return new Answer.Item(label, value);
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "Foram 12775 de ouro.",
        "Foram 12.775 de ouro.",
        "Foram 12,8 mil de ouro.",
        "Foram 12,7k de ouro.",
        "A participação média foi de 46,7%.",
        "A participação média foi de 47 por cento.",
        "A participação média foi de 0,47.",
        "O jogo durou 55:14.",
        "O jogo durou 55 minutos e 14 segundos.",
        "O jogo durou 55min14s.",
        "O jogo durou 55,2 minutos.",
        "A duração média foi de 32,65, ou 32,6, ou 32,7 minutos.",
        "Ficou 9.310 de ouro atrás.",
        "Foi em 17/01/2026, na semana 2.",
        "Não houve nenhum empate."
      })
  void aNumberOfTheRowsMayBeWrittenAsPeopleDo(String text) {
    NumberCheck check =
        check(List.of(12775, 0.4666, 3314, 32.65, -9310, "2026-01-17T18:00:00", "Cup, semana 2"));
    assertThat(check.accepts(text, ALL)).isTrue();
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "O split 1 teve 999 jogos.",
        "O split 1 teve 999 jogos, não 30.",
        "O split 1 teve ９９９ jogos.",
        "O split 1 teve ⁹⁹⁹ jogos.",
        "O split 1 teve novecentos e noventa e nove jogos.",
        "O split 1 teve mil jogos.",
        "O split 1 teve 30 mil jogos.",
        "O split 1 teve 300 jogos.",
        "O split 1 teve 30,5 jogos.",
        "O split 1 teve 30 jogos em 2024.",
        "O split 1 teve 30 jogos, o 4º maior.",
        "O split 1 teve 30 jogos de 22 minutos e 5 segundos."
      })
  void aNumberFromNowhereIsRefused(String text) {
    assertThat(check(List.of(30)).accepts(text, ALL)).isFalse();
  }

  @Test
  void theTextMayUseTheNumbersOfTheSqlAndTheRowCount() {
    NumberCheck check = check(List.of("Zest", 24), List.of("Boal", 20), List.of("Robo", 19));
    assertThat(check.accepts("Os 3 primeiros até os 15 minutos do split 1 de 2026.", ALL)).isTrue();
    assertThat(check.accepts("Com 5 mil de ouro, Boal ficou em 2º.", ALL)).isTrue();
    // The SQL looked at the first 15 minutes, not at the first 10.
    assertThat(check.accepts("Zest foi o melhor antes dos 10 minutos.", ALL)).isFalse();
  }

  /** Long rows do not all fit in the prompt, which then tells the model how many it sees. */
  @Test
  void theTextMaySayHowManyRowsTheModelSaw() {
    List<List<Object>> rows = Collections.nCopies(50, List.<Object>of("LOUD"));
    NumberCheck check = new NumberCheck("SELECT 1", new QueryResult(List.of(), rows, Set.of()), 25);
    assertThat(check.accepts("Os 25 primeiros de 50.", ALL)).isTrue();
    assertThat(check.accepts("Os 12 primeiros de 50.", ALL)).isFalse();
  }

  @Test
  void anItemsNumbersMustBeInTheRowItNames() {
    NumberCheck check =
        check(List.of("LØS", 24, 0.6), List.of("FURIA", 20, 0.5), List.of("Fluxo W7M", 15, 0.4));
    assertThat(check.accepts(item("FURIA", "20 vitórias (50%)"))).isTrue();
    assertThat(check.accepts(item("Fluxo W7M", "15 vitórias"))).isTrue();
    assertThat(check.accepts(item("furia", ""))).isTrue();
    assertThat(check.accepts(item("FURIA", "24 vitórias"))).as("the value of LØS").isFalse();
    assertThat(check.accepts(item("FURIA", "20 vitórias (60%)"))).as("two rows mixed").isFalse();
    assertThat(check.accepts(item("Los", "99 vitórias"))).as("a name not in the rows").isFalse();
    assertThat(check.accepts(item("FURIA", "3 vitórias"))).as("only the row count").isFalse();
  }

  @Test
  void listsNullsAndBooleansInTheRowsAreRead() {
    NumberCheck check = check(Arrays.asList("Robo", List.of(7, List.of("T1", 8.5))));
    assertThat(check.accepts("Robo: 7, com 8,5 na T1.", ALL)).isTrue();
    NumberCheck empty =
        new NumberCheck(
            SQL, new QueryResult(List.of(), List.of(Arrays.asList(null, true)), Set.of()), 1);
    assertThat(empty.accepts("Não achei dados de 2026.", ALL)).isTrue();
  }

  /** What is cut off is not shown, so it is not checked; a number across the cut is read whole. */
  @Test
  void onlyWhatIsShownIsChecked() {
    NumberCheck check = check(List.of(1234));
    String text = "Foram 1234 abates, e 99 a mais.";
    assertThat(check.accepts(text, 8)).isTrue();
    assertThat(check.accepts(text, ALL)).isFalse();
  }

  /** The reply and the rows may both be hostile, on 0.1 CPU. */
  @Test
  void aHostileReplyIsCheckedFast() {
    List<Object> cells =
        java.util.stream.IntStream.range(0, 40_000).<Object>mapToObj(i -> i).toList();
    String text = "9".repeat(4000) + " " + "1.23456789 7,1 ".repeat(400);
    org.junit.jupiter.api.Assertions.assertTimeoutPreemptively(
        Duration.ofSeconds(5),
        () -> assertThat(check(cells).accepts(text, text.length())).isFalse());
  }
}
