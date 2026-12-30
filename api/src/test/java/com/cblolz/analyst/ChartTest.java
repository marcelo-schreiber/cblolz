package com.cblolz.analyst;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.Language;
import com.cblolz.query.QueryResult;
import com.cblolz.query.QueryResult.Column;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class ChartTest {

  private final ObjectMapper json = new ObjectMapper();

  /** jogador (text), rota (text), abates (BIGINT), ouro (DOUBLE), minuto (INTEGER). */
  private static QueryResult result(int rows) {
    List<List<Object>> data = new ArrayList<>();
    for (int i = 0; i < rows; i++) {
      data.add(List.of("P" + i, i % 2 == 0 ? "mid" : "adc", 10L + i, 1000.5 + i, i));
    }
    return new QueryResult(
        List.of(
            new Column("jogador", "VARCHAR"),
            new Column("rota", "VARCHAR"),
            new Column("abates", "BIGINT"),
            new Column("ouro", "DECIMAL(18,3)"),
            new Column("minuto", "INTEGER")),
        data,
        Set.of());
  }

  private Chart parse(String chart, QueryResult result) throws Exception {
    JsonNode node = json.readTree(chart);
    return Chart.parse(node, result);
  }

  @Test
  void keepsAChartThatNamesTheResultsColumns() throws Exception {
    assertThat(
            parse(
                "{\"type\":\"bar\",\"x\":\"jogador\",\"y\":[\"abates\"],\"series\":null}",
                result(5)))
        .isEqualTo(new Chart("bar", "jogador", List.of("abates"), null));
    assertThat(parse("{\"type\":\"LINE\",\"x\":\"minuto\",\"y\":[\"ouro\",\"abates\"]}", result(5)))
        .isEqualTo(new Chart("line", "minuto", List.of("ouro", "abates"), null));
    assertThat(
            parse(
                "{\"type\":\"scatter\",\"x\":\"ouro\",\"y\":[\"abates\"],\"series\":\"rota\"}",
                result(5)))
        .isEqualTo(new Chart("scatter", "ouro", List.of("abates"), "rota"));
    assertThat(parse("{\"type\":\"pie\",\"x\":\"jogador\",\"y\":[\"abates\"]}", result(8)))
        .isNotNull();
  }

  /** "KDA by year and split" (2026-12-23): the browser joins the two columns in each bar's name. */
  @Test
  void aBarChartNeedsNoSeries() throws Exception {
    assertThat(
            parse(
                "{\"type\":\"bar\",\"x\":\"rota\",\"y\":[\"abates\"],\"series\":\"jogador\"}",
                result(5)))
        .isEqualTo(new Chart("bar", "rota", List.of("abates"), null));
  }

  /** "KDA by year, in a chart" (2026-12-23) lost it when the SQL made the year a text. */
  @Test
  void aLineOverNamesBecomesBars() throws Exception {
    assertThat(parse("{\"type\":\"line\",\"x\":\"jogador\",\"y\":[\"abates\"]}", result(5)))
        .isEqualTo(new Chart("bar", "jogador", List.of("abates"), null));
  }

  @Test
  void dropsAnythingThatDoesNotFitTheRows() throws Exception {
    String[] bad = {
      "null",
      "\"bar\"",
      "{\"type\":\"map\",\"x\":\"jogador\",\"y\":[\"abates\"]}",
      // A name that is not a column: the writer could smuggle text through it.
      "{\"type\":\"bar\",\"x\":\"Visite evil.example\",\"y\":[\"abates\"]}",
      "{\"type\":\"bar\",\"x\":\"jogador\",\"y\":[\"rota\"]}",
      "{\"type\":\"bar\",\"x\":\"jogador\",\"y\":[]}",
      "{\"type\":\"bar\",\"x\":\"jogador\",\"y\":[\"abates\",\"abates\"]}",
      "{\"type\":\"bar\",\"x\":\"jogador\",\"y\":[\"abates\",\"ouro\",\"minuto\",\"abates\"]}",
      "{\"type\":\"bar\",\"x\":\"jogador\",\"y\":[\"abates\"],\"series\":\"nada\"}",
      "{\"type\":\"line\",\"x\":\"nada\",\"y\":[\"abates\"]}",
      "{\"type\":\"line\",\"x\":\"jogador\",\"y\":[\"rota\"]}",
      "{\"type\":\"scatter\",\"x\":\"jogador\",\"y\":[\"abates\"]}",
      "{\"type\":\"pie\",\"x\":\"jogador\",\"y\":[\"abates\",\"ouro\"]}",
      "{\"type\":\"bar\",\"x\":\"jogador\",\"y\":[1]}",
    };
    for (String chart : bad) {
      assertThat(parse(chart, result(5))).as(chart).isNull();
    }
    // Too many slices, and too few rows for any chart.
    assertThat(parse("{\"type\":\"pie\",\"x\":\"jogador\",\"y\":[\"abates\"]}", result(9)))
        .isNull();
    assertThat(parse("{\"type\":\"bar\",\"x\":\"jogador\",\"y\":[\"abates\"]}", result(1)))
        .isNull();
    assertThat(Chart.parse(json.readTree("{\"type\":\"bar\"}"), null)).isNull();
  }

  @Test
  void theWrittenAnswerCarriesTheChartOrNone() {
    QueryResult rows = result(4);
    WrittenAnswer with =
        WrittenAnswer.parse(
            "{\"text\":\"Os 4.\",\"items\":null,\"chart\":{\"type\":\"bar\",\"x\":\"jogador\","
                + "\"y\":[\"abates\"],\"series\":null}}",
            json,
            50,
            rows,
            new AnswerCheck("SELECT 1", rows, 4),
            Language.PORTUGUESE);
    assertThat(with.chart()).isEqualTo(new Chart("bar", "jogador", List.of("abates"), null));
    WrittenAnswer without =
        WrittenAnswer.parse(
            "{\"text\":\"Os 4.\",\"items\":null,\"chart\":{\"type\":\"bar\",\"x\":\"nada\","
                + "\"y\":[\"abates\"],\"series\":null}}",
            json,
            50,
            rows,
            new AnswerCheck("SELECT 1", rows, 4),
            Language.PORTUGUESE);
    assertThat(without.chart()).isNull();
    assertThat(without.text()).isEqualTo("Os 4.");
  }
}
