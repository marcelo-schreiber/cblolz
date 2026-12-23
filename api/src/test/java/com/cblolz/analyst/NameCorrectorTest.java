package com.cblolz.analyst;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.analyst.NameCorrector.Corrected;
import com.cblolz.query.DatabaseSchema;
import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryFailedException;
import com.cblolz.query.QueryProblem;
import com.cblolz.query.QueryResult;
import com.cblolz.query.SqlExecutor;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class NameCorrectorTest {

  private static final List<List<Object>> NAMES =
      List.of(
          List.of("PLAYER", "tinowns"),
          List.of("PLAYER", "Robo"),
          List.of("PLAYER", "Trigo"),
          List.of("PLAYER", "Kiari"),
          List.of("PLAYER", "Kiara"),
          List.of("PLAYER", "DoRun"),
          List.of("TEAM", "FURIA"),
          List.of("TEAM", "KaBuM! Ilha das Lendas"),
          List.of("CHAMPION", "Kai'Sa"),
          List.of("CHAMPION", "Miss Fortune"),
          List.of("OTHER", "Lâmina de Doran"));

  private int failures;
  private int loads;

  private final NameCorrector corrector =
      new NameCorrector(
          new SqlExecutor() {
            @Override
            public QueryResult run(String sql) {
              throw new UnsupportedOperationException();
            }

            @Override
            public QueryResult runFixed(FixedQuery query, String argument) {
              assertThat(query).isEqualTo(FixedQuery.NAMES);
              loads++;
              if (failures-- > 0) {
                throw new QueryFailedException(
                    QueryFailedException.Kind.BUSY,
                    QueryProblem.of(QueryProblem.Code.NO_SLOT),
                    null);
              }
              return new QueryResult(
                  List.of(
                      new QueryResult.Column("kind", "VARCHAR"),
                      new QueryResult.Column("name", "VARCHAR")),
                  NAMES,
                  Set.of());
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

  private static String like(String column, String text) {
    return "regexp_replace(strip_accents(lower(%s)), '[^a-z0-9]', '', 'g') LIKE '%%%s%%'"
        .formatted(column, text);
  }

  @ParameterizedTest
  @CsvSource({
    "p.nickname, tinows, tinowns, tinowns",
    "p.nickname, tinwons, tinowns, tinowns",
    "t.organization, furya, furia, FURIA",
    "t.organization, kabun, kabum, KaBuM!",
    "c.name, misfortuni, missfortune, Miss Fortune",
    "s.champion, kaisaa, kaisa, Kai'Sa",
  })
  void fixesAMisspelledName(String column, String wrong, String right, String shown) {
    assertThat(corrector.correct("SELECT 1 FROM x WHERE " + like(column, wrong) + " AND y = 2"))
        .isEqualTo(
            new Corrected(
                "SELECT 1 FROM x WHERE " + like(column, right) + " AND y = 2", List.of(shown)));
  }

  @ParameterizedTest
  @CsvSource({
    // Part of a name, or a name.
    "p.nickname, tinow",
    "p.nickname, tinowns",
    // Too short to guess, too far, or as close to two names.
    "p.nickname, robu",
    "p.nickname, faker",
    "p.nickname, kiaro",
    // One letter from DoRun, but a name the database has elsewhere.
    "p.nickname, doran",
    // A name of another kind, or a column that is not a name.
    "t.organization, tinows",
    "g.round_name, trigu",
  })
  void leavesTheRestAsItIs(String column, String text) {
    String sql = "SELECT 1 FROM x WHERE " + like(column, text);
    assertThat(corrector.correct(sql)).isEqualTo(new Corrected(sql, List.of()));
  }

  @Test
  void readsEachComparisonWithItsOwnColumn() {
    String sql = "SELECT p.nickname FROM x WHERE %s AND (%s OR %s)";
    assertThat(
            corrector.correct(
                sql.formatted(
                    like("t.organization", "furya"),
                    "p.nickname ILIKE '%Tinows%'",
                    like("p.nickname", "trigoo"))))
        .isEqualTo(
            new Corrected(
                sql.formatted(
                    like("t.organization", "furia"),
                    "p.nickname ILIKE '%tinowns%'",
                    like("p.nickname", "trigo")),
                List.of("FURIA", "tinowns", "Trigo")));
  }

  @ParameterizedTest
  @ValueSource(strings = {"SELECT count(*) FROM games", "SELECT 1 WHERE nickname LIKE '%", ""})
  void doesNotLoadTheNamesWithoutAComparison(String sql) {
    assertThat(corrector.correct(sql).sql()).isEqualTo(sql);
    assertThat(loads).isZero();
  }

  @Test
  void runsTheSqlAsItIsWhenTheNamesCannotBeReadAndTriesAgain() {
    failures = 1;
    String sql = "SELECT 1 FROM x WHERE " + like("p.nickname", "tinows");

    assertThat(corrector.correct(sql).names()).isEmpty();
    assertThat(corrector.correct(sql).names()).containsExactly("tinowns");
    assertThat(corrector.correct(sql).names()).containsExactly("tinowns");
    assertThat(loads).isEqualTo(2);
  }
}
