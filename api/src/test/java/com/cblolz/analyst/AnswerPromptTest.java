package com.cblolz.analyst;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.query.QueryResult;
import com.cblolz.query.QueryResult.Column;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** What the answer writer sees of a result: always within its bytes, untouched when it fits. */
class AnswerPromptTest {

  private final ObjectMapper json = new ObjectMapper();

  private static QueryResult result(List<String> names, List<List<Object>> rows) {
    return new QueryResult(
        names.stream().map(name -> new Column(name, "VARCHAR")).toList(), rows, Set.of());
  }

  private static List<String> names(int count) {
    return IntStream.range(0, count).mapToObj(i -> "c" + i).toList();
  }

  private static int bytes(String text) {
    return text.getBytes(StandardCharsets.UTF_8).length;
  }

  private AnswerPrompt.Shown shown(QueryResult result) {
    AnswerPrompt.Shown shown = AnswerPrompt.shown(result, 50, json);
    assertThat(bytes(shown.rows())).isLessThanOrEqualTo(AnswerPrompt.MAX_ROWS_BYTES);
    assertThat(bytes(shown.columns())).isLessThanOrEqualTo(AnswerPrompt.MAX_COLUMNS_BYTES);
    return shown;
  }

  /** The whole prompt, character by character: a change here changes the answers' accuracy. */
  @Test
  void aResultThatFitsIsShownAsItIs() {
    QueryResult result =
        new QueryResult(
            List.of(new Column("Jogador", "VARCHAR"), new Column("Média \"KDA\"", "DOUBLE")),
            List.of(
                Arrays.asList("Titan", 4.5),
                Arrays.asList("Kai'Sa", null),
                List.of(List.of("a", 1), new BigDecimal("0.15"))),
            Set.of(QueryResult.Truncation.ROWS));
    SqlPlan plan = new SqlPlan("SELECT 1", List.of("Uma.", "Duas."), null);

    AnswerPrompt.Shown shown = shown(result);

    assertThat(shown.cut()).isFalse();
    assertThat(AnswerPrompt.messages(" Quem? ", plan, result, shown).get(1).text())
        .isEqualTo(
            """
            Pergunta: Quem?
            Suposições: Uma.; Duas.
            SQL executado: SELECT 1
            Colunas: ["Jogador","Média \\"KDA\\""]
            Linhas: [["Titan",4.5],["Kai'Sa",null],[["a",1],0.15]]
            Notas: Mostrando só as primeiras linhas do resultado.
            """);
  }

  @Test
  void rowsAreHalvedBeforeAnyCellIsCut() {
    List<List<Object>> rows = new ArrayList<>(Collections.nCopies(50, List.of("x".repeat(500))));

    AnswerPrompt.Shown shown = shown(result(names(1), rows));

    assertThat(shown.count()).isEqualTo(12);
    assertThat(shown.cut()).isFalse();
    assertThat(shown.rows()).doesNotContain(AnswerPrompt.CUT);
  }

  @ParameterizedTest
  @ValueSource(strings = {"7", "é", "€", "𐤀", "\"", "\\", "\u0001", "\n"})
  void aSingleWideRowIsCutBetweenCharacters(String character) throws Exception {
    AnswerPrompt.Shown shown =
        shown(
            result(
                names(3),
                List.of(List.of("LOUD", character.repeat(9_000 / character.length()), 42))));

    JsonNode row = json.readTree(shown.rows()).get(0);
    assertThat(shown.cut()).isTrue();
    // The short cells are whole; the long one uses the room that is left.
    assertThat(row.get(0).asText()).isEqualTo("LOUD");
    assertThat(row.get(2).asInt()).isEqualTo(42);
    assertThat(row.get(1).asText())
        .endsWith(character + AnswerPrompt.CUT)
        .matches(text -> text.replace(character, "").equals(AnswerPrompt.CUT), "whole characters");
    assertThat(bytes(shown.rows())).isGreaterThan(AnswerPrompt.MAX_ROWS_BYTES - 20);
  }

  @Test
  void longListsKeepTheirFirstElements() throws Exception {
    List<Object> list = new ArrayList<>(Collections.nCopies(100, "z".repeat(200)));

    JsonNode cell =
        json.readTree(shown(result(names(1), List.of(List.of(list)))).rows()).get(0).get(0);

    assertThat(cell.size()).isBetween(30, 100);
    assertThat(cell.get(0).asText()).isEqualTo("z".repeat(200));
    assertThat(cell.get(cell.size() - 1).asText()).isEqualTo(AnswerPrompt.CUT);
  }

  /** Half a number would be a wrong one. */
  @Test
  void aNumberThatDoesNotFitIsLeftOutWhole() throws Exception {
    BigDecimal number = new BigDecimal("12345678901234567890123456789012345678");

    AnswerPrompt.Shown shown =
        shown(result(names(300), List.of(new ArrayList<>(Collections.nCopies(300, number)))));

    for (JsonNode cell : json.readTree(shown.rows()).get(0)) {
      assertThat(cell.asText()).isEqualTo(AnswerPrompt.CUT);
    }
  }

  @Test
  void namesAreCutAndTheLastColumnsLeftOutWithTheirCells() throws Exception {
    List<List<Object>> rows =
        List.of(
            new ArrayList<>(Collections.nCopies(5_000, 1234567890)),
            new ArrayList<>(Collections.nCopies(5_000, null)));

    AnswerPrompt.Shown many = shown(result(names(5_000), rows));
    AnswerPrompt.Shown empty = shown(result(Collections.nCopies(5_000, ""), rows));
    AnswerPrompt.Shown one = shown(result(List.of("ã".repeat(3_000)), List.of(List.of(1))));

    for (AnswerPrompt.Shown shown : List.of(many, empty)) {
      JsonNode columns = json.readTree(shown.columns());
      JsonNode row = json.readTree(shown.rows()).get(0);
      assertThat(shown.cut()).isTrue();
      assertThat(columns.size()).isEqualTo(row.size()).isGreaterThan(200);
      assertThat(columns.get(columns.size() - 1).asText()).isEqualTo(AnswerPrompt.CUT);
      assertThat(row.get(row.size() - 1).asText()).isEqualTo(AnswerPrompt.CUT);
    }
    assertThat(json.readTree(one.columns()).get(0).asText()).matches("ã{47}…");
    assertThat(one.rows()).isEqualTo("[[1]]");
  }

  @Test
  void theNotesFitTheirShareOfTheWorstCase() {
    QueryResult result =
        new QueryResult(
            List.of(new Column("c", "VARCHAR")),
            new ArrayList<>(Collections.nCopies(200, List.of("x".repeat(9_000)))),
            Set.of(QueryResult.Truncation.values()));
    SqlPlan plan = new SqlPlan("SELECT 1", List.of(), null);

    String text = AnswerPrompt.messages("P?", plan, result, shown(result)).get(1).text();

    assertThat(bytes(text.substring(text.indexOf("Notas: "))))
        .isLessThan(AnswerPrompt.MAX_NOTES_BYTES);
  }

  /** The check reads the whole cells: a number cut in half is no number of the data. */
  @Test
  void numbersOfACutCellAreCheckedAgainstTheWholeOne() {
    String cell = "9".repeat(3) + " " + "x".repeat(9_000) + " 1234";
    QueryResult result = result(names(2), List.of(List.of("LOUD", cell)));
    NumberCheck check = new NumberCheck("SELECT 1", result, shown(result).count());

    assertThat(check.accepts("Foram 999.", 280)).isTrue();
    assertThat(check.accepts("Foram 1234.", 280)).isTrue();
    assertThat(check.accepts("Foram 123.", 280)).isFalse();
    assertThat(check.accepts(new Answer.Item("LOUD", "999"))).isTrue();
    assertThat(check.accepts(new Answer.Item(cell.substring(0, 60) + "…", "12"))).isFalse();
  }
}
