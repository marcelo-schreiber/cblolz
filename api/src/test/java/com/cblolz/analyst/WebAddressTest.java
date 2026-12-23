package com.cblolz.analyst;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.cblolz.query.DatabaseSchema;
import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryRejectedException;
import com.cblolz.query.QueryResult;
import com.cblolz.query.QueryResult.Column;
import com.cblolz.query.SqlExecutor;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** PI-005: no link reaches the page, whoever writes it. */
class WebAddressTest {

  private static final SqlExecutor NAMES =
      new SqlExecutor() {
        @Override
        public QueryResult run(String sql) {
          throw new AssertionError("only the fixed query");
        }

        @Override
        public QueryResult runFixed(FixedQuery query) {
          assertThat(query).isEqualTo(FixedQuery.DOTTED_NAMES);
          return result("name", "INTZ.Genesis");
        }

        @Override
        public DatabaseSchema schema() {
          throw new AssertionError("only the fixed query");
        }

        @Override
        public int maxRows() {
          return 50;
        }
      };

  private static QueryResult result(String column, Object cell) {
    return new QueryResult(
        List.of(new Column(column, "VARCHAR")), List.of(List.of(cell)), Set.of());
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "exemplo.com",
        "Veja em exemplo.com/x.",
        "https://1.1.1.1",
        "www exemplo",
        "fale com @loja",
        "exemplo。com",
        "exemplo．com",
        "INTZ.Genesis.exemplo.com"
      })
  void anAddressIsRefusedInACellAListOrAHeader(String text) {
    for (QueryResult result :
        List.of(result("Time", text), result("Time", List.of("LOUD", text)), result(text, 1))) {
      assertThatThrownBy(() -> WebAddress.check(result, NAMES))
          .as(text)
          .isInstanceOf(QueryRejectedException.class);
    }
    assertThat(WebAddress.onlyFrom(result("Time", "LOUD"), text)).as(text).isFalse();
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "INTZ.Genesis",
        "A INTZ.Genesis venceu.",
        "12.581 de ouro, 46.7%, 55:14",
        "Fim. Outra frase",
        "K.O. do time, d.C.",
        "patch 14.1b"
      })
  void namesNumbersAndSentencesAreNotAddresses(String text) {
    assertThatCode(() -> WebAddress.check(result("Time", text), NAMES)).doesNotThrowAnyException();
    assertThat(WebAddress.onlyFrom(result("Time", "INTZ.Genesis"), text)).as(text).isTrue();
  }

  @Test
  void theAnswerMayOnlyRepeatAnAddressOfItsRows() {
    assertThat(WebAddress.onlyFrom(result("Time", "LOUD"), "A INTZ.Genesis venceu.")).isFalse();
  }
}
