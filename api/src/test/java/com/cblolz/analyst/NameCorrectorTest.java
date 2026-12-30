package com.cblolz.analyst;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.Language;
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
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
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
    QueryProperties limits = limits(TestDatabase.fixture());
    database = new ReadOnlyDatabase(limits);
    corrector = new NameCorrector(new QueryEngine(database, new SqlValidator(10_000, 64), limits));
  }

  @AfterAll
  static void close() throws Exception {
    database.close();
  }

  /** SC-003: a player whose nickname is nearly a category must not take its place. */
  @Test
  void leavesTheCategoriesAloneWhateverThePlayersAreCalled(@TempDir Path dir) throws Exception {
    Path copy = Files.copy(TestDatabase.fixture(), dir.resolve("copy.duckdb"));
    try (Connection connection = DriverManager.getConnection("jdbc:duckdb:" + copy);
        Statement statement = connection.createStatement()) {
      statement.execute("UPDATE players SET nickname = 'Suport' WHERE nickname = 'tinowns'");
      statement.execute("UPDATE players SET nickname = 'Dragoon' WHERE nickname = 'Robo'");
    }
    QueryProperties limits = limits(copy);
    String sql =
        "SELECT 1 FROM x WHERE role = 'support' AND event_type = 'dragon' AND n = 'suportt'";
    try (ReadOnlyDatabase poisoned = new ReadOnlyDatabase(limits)) {
      assertThat(
              new NameCorrector(new QueryEngine(poisoned, new SqlValidator(10_000, 64), limits))
                  .correct("", sql, Language.PORTUGUESE)
                  .sql())
          .isEqualTo(sql.replace("suportt", "Suport"));
    }
  }

  private static QueryProperties limits(Path database) {
    return new QueryProperties(
        database,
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
    assertThat(
            corrector.correct(
                "",
                "SELECT 1 FROM x WHERE " + like("y", wrong) + " AND z = 2",
                Language.PORTUGUESE))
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
    assertThat(corrector.correct("", sql, Language.PORTUGUESE))
        .isEqualTo(new Corrected(sql, List.of()));
  }

  @Test
  void fixesEveryNameOfTheQueryAndNothingElse() {
    String sql =
        "SELECT \"D'tinows\" FROM x WHERE a ILIKE '%%%s%%' AND %s AND %s AND r IN ('top', 'mid')";
    Corrected corrected =
        corrector.correct(
            "",
            sql.formatted("Tinows", like("b", "cariock"), like("c", "loud")),
            Language.PORTUGUESE);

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
    assertThat(corrector.correct("", sql + wrong, Language.PORTUGUESE).sql())
        .isEqualTo(sql + right);
  }

  @Test
  void leavesTheTextsTheSqlOnlyShowsAsTheyAre() {
    String shown =
        "SELECT 'cariock' AS \"tinows\", CASE WHEN s.win THEN 'cariock' ELSE 'tinows' END FROM x"
            + " WHERE p.nickname = ";

    assertThat(corrector.correct("", shown + "'robbo'", Language.PORTUGUESE).sql())
        .isEqualTo(shown + "'Robo'");
  }

  @Test
  void saysHowTheNameWasReadWhenTheModelFixedItItself() {
    String sql = "SELECT 1 FROM x WHERE " + like("p.nickname", "tinowns");

    assertThat(corrector.correct("Qual o KDA do Tinows? E do robbo?", sql, Language.PORTUGUESE))
        .isEqualTo(new Corrected(sql, List.of("Entendi \"tinows\" como o jogador tinowns.")));
    assertThat(
            corrector
                .correct(
                    "Quantos barões o Robo roubo?",
                    "SELECT 1 WHERE " + like("n", "robo"),
                    Language.PORTUGUESE)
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

    assertThat(busy.correct("", sql, Language.PORTUGUESE)).isEqualTo(new Corrected(sql, List.of()));
    // Neither asks the worker: no text, and more quoted text than the validator takes.
    assertThat(corrector.correct("", "SELECT count(*) FROM games", Language.PORTUGUESE).notes())
        .isEmpty();
    assertThat(
            corrector
                .correct("", sql + " OR " + like("n", "x".repeat(1000)), Language.PORTUGUESE)
                .notes())
        .isEmpty();
  }
}
