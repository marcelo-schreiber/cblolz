package com.cblolz.analyst;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.TestDatabase;
import com.cblolz.analyst.NameCorrector.Corrected;
import com.cblolz.query.DatabaseSchema;
import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryEngine;
import com.cblolz.query.QueryFailedException;
import com.cblolz.query.QueryProblem;
import com.cblolz.query.QueryProperties;
import com.cblolz.query.QueryResult;
import com.cblolz.query.ReadOnlyDatabase;
import com.cblolz.query.SqlExecutor;
import com.cblolz.query.SqlValidator;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.util.unit.DataSize;

/** Misspelled names against the fixture database (LOUD x paiN Gaming). */
class NameCorrectorTest {

  private static ReadOnlyDatabase database;
  private static NameCorrector corrector;

  @BeforeAll
  static void open() throws Exception {
    QueryProperties limits = limits();
    database = new ReadOnlyDatabase(limits);
    corrector = new NameCorrector(new QueryEngine(database, new SqlValidator(10_000, 64), limits));
  }

  @AfterAll
  static void close() throws Exception {
    database.close();
  }

  private static QueryProperties limits() {
    return new QueryProperties(
        TestDatabase.fixture(),
        50,
        200,
        20,
        262_144,
        Duration.ofSeconds(10),
        "256MB",
        1,
        10_000,
        64,
        2,
        Duration.ofSeconds(1),
        new QueryProperties.Worker(
            DataSize.ofMegabytes(320),
            DataSize.ofMegabytes(64),
            Duration.ofSeconds(30),
            Duration.ofSeconds(2),
            false));
  }

  private static String like(String column, String text) {
    return "regexp_replace(strip_accents(lower(%s)), '[^a-z0-9]', '', 'g') LIKE '%%%s%%'"
        .formatted(column, text);
  }

  @ParameterizedTest
  @CsvSource({
    "tinows, tinowns, o jogador tinowns",
    "tinwons, tinowns, o jogador tinowns",
    "robbo, robo, o jogador Robo",
    "dinquedo, dynquedo, o jogador dyNquedo",
    "paimgaming, paingaming, o time paiN Gaming",
    "sejuanni, sejuani, o campeão Sejuani",
  })
  void fixesAMisspelledName(String wrong, String right, String shown) {
    assertThat(corrector.correct("", "SELECT 1 FROM x WHERE " + like("y", wrong) + " AND z = 2"))
        .isEqualTo(
            new Corrected(
                "SELECT 1 FROM x WHERE " + like("y", right) + " AND z = 2",
                List.of("Entendi \"%s\" como %s.".formatted(wrong, shown))));
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        // A name, or part of one.
        "tinowns",
        "tinow",
        "pain",
        // Like no name.
        "faker",
        "semifinals",
        "",
      })
  void leavesTheRestAsItIs(String text) {
    String sql = "SELECT 1 FROM x WHERE " + like("p.nickname", text);
    assertThat(corrector.correct("", sql)).isEqualTo(new Corrected(sql, List.of()));
  }

  @Test
  void fixesEveryNameOfTheQueryAndNothingElse() {
    String sql =
        "SELECT \"D'tinows\" FROM x WHERE a ILIKE '%%%s%%' AND %s AND %s AND r IN ('top', 'mid')";
    Corrected corrected =
        corrector.correct("", sql.formatted("Tinows", like("b", "cariock"), like("c", "loud")));

    assertThat(corrected.sql())
        .isEqualTo(sql.formatted("tinowns", like("b", "cariok"), like("c", "loud")));
    assertThat(corrected.notes())
        .containsExactlyInAnyOrder(
            "Entendi \"tinows\" como o jogador tinowns.",
            "Entendi \"cariock\" como o jogador CarioK.");
  }

  /** Without wildcards the text must be the whole name, as the database writes it. */
  @ParameterizedTest
  @CsvSource({
    "= 'tinows', = 'tinowns'",
    "= 'dinquedo', = 'dyNquedo'",
    "= 'Pain Gamming', = 'paiN Gaming'",
    "'IN (''robbo'', ''tinowns'')', 'IN (''Robo'', ''tinowns'')'",
  })
  void fixesANameHoweverItIsCompared(String wrong, String right) {
    String sql = "SELECT 1 FROM x WHERE p.nickname ";
    assertThat(corrector.correct("", sql + wrong).sql()).isEqualTo(sql + right);
  }

  @Test
  void leavesTheTextsTheSqlOnlyShowsAsTheyAre() {
    String shown =
        "SELECT 'cariock' AS \"tinows\", CASE WHEN s.win THEN 'cariock' ELSE 'tinows' END FROM x"
            + " WHERE p.nickname = ";

    assertThat(corrector.correct("", shown + "'robbo'").sql()).isEqualTo(shown + "'Robo'");
  }

  @Test
  void saysHowTheNameWasReadWhenTheModelFixedItItself() {
    String sql = "SELECT 1 FROM x WHERE " + like("p.nickname", "tinowns");

    assertThat(corrector.correct("Qual o KDA do Tinows? E do robbo?", sql))
        .isEqualTo(new Corrected(sql, List.of("Entendi \"tinows\" como o jogador tinowns.")));
    assertThat(
            corrector
                .correct("Quantos barões o Robo roubo?", "SELECT 1 WHERE " + like("n", "robo"))
                .notes())
        .isEmpty();
  }

  @Test
  void runsTheSqlAsItIsWhenTheNamesCannotBeRead() {
    NameCorrector busy =
        new NameCorrector(
            new SqlExecutor() {
              @Override
              public QueryResult run(String sql) {
                throw new UnsupportedOperationException();
              }

              @Override
              public QueryResult runFixed(FixedQuery query, String argument) {
                throw new QueryFailedException(
                    QueryFailedException.Kind.BUSY,
                    QueryProblem.of(QueryProblem.Code.NO_SLOT),
                    null);
              }

              @Override
              public DatabaseSchema schema() {
                throw new UnsupportedOperationException();
              }

              @Override
              public int maxRows() {
                return 50;
              }
            });
    String sql = "SELECT 1 FROM x WHERE " + like("p.nickname", "tinows");

    assertThat(busy.correct("", sql)).isEqualTo(new Corrected(sql, List.of()));
    // Neither asks the worker: no text, and more quoted text than the validator takes.
    assertThat(corrector.correct("", "SELECT count(*) FROM games").notes()).isEmpty();
    assertThat(corrector.correct("", sql + " OR " + like("n", "x".repeat(1000))).notes()).isEmpty();
  }
}
