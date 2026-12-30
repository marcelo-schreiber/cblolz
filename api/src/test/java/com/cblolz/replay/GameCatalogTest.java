package com.cblolz.replay;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.Language;
import com.cblolz.query.DatabaseSchema;
import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryFailedException;
import com.cblolz.query.QueryProblem;
import com.cblolz.query.QueryResult;
import com.cblolz.query.SqlExecutor;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

public class GameCatalogTest {

  public static final String GAME = "LOLTMNT01_472375";

  /** A worker whose catalog has one game, a best of five final with a video. */
  public static SqlExecutor executor() {
    return executor(new AtomicInteger(), 0);
  }

  static SqlExecutor executor(AtomicInteger calls, int failures) {
    return new SqlExecutor() {
      @Override
      public QueryResult run(String sql) {
        throw new UnsupportedOperationException();
      }

      @Override
      public QueryResult runFixed(FixedQuery query) {
        if (calls.incrementAndGet() <= failures) {
          throw new QueryFailedException(
              QueryFailedException.Kind.BUSY, QueryProblem.of(QueryProblem.Code.NO_SLOT), null);
        }
        return new QueryResult(
            List.of(
                column("id", "VARCHAR"),
                column("blue_team", "VARCHAR"),
                column("red_team", "VARCHAR"),
                column("tournament", "VARCHAR"),
                column("round_name", "VARCHAR"),
                column("game_in_series", "INTEGER"),
                column("best_of", "INTEGER"),
                column("duration_seconds", "INTEGER"),
                column("has_vod", "BOOLEAN")),
            List.of(
                List.of(
                    GAME,
                    "FURIA",
                    "LØS",
                    "CBLOL 2026 Split 2 Playoffs",
                    "Finals",
                    5,
                    5,
                    2123,
                    true)),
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
    };
  }

  static QueryResult.Column column(String name, String type) {
    return new QueryResult.Column(name, type);
  }

  @Test
  void namesAGameFromTheDataInPortuguese() {
    GameCatalog.Game game = new GameCatalog(executor()).find(GAME);

    assertThat(game.label()).isEqualTo("FURIA x LØS · CBLOL 2026 Split 2 Playoffs, final · jogo 5");
    assertThat(game.durationSeconds()).isEqualTo(2123);
    assertThat(game.hasVod()).isTrue();
    assertThat(
            GameCatalog.label("A", "B", "CBLOL 2024 Split 1", "Week 3", 1, 1, Language.PORTUGUESE))
        .isEqualTo("A x B · CBLOL 2024 Split 1, semana 3");
    assertThat(GameCatalog.label("A", "B", "CBLOL 2024 Split 1", "Week 3", 2, 3, Language.ENGLISH))
        .isEqualTo("A vs B · CBLOL 2024 Split 1, week 3 · game 2");
    assertThat(GameCatalog.round("Round 2", Language.PORTUGUESE)).isEqualTo("rodada 2");
    assertThat(GameCatalog.round("Play-In Last Chance", Language.PORTUGUESE))
        .isEqualTo("play-in last chance");
    assertThat(GameCatalog.round(null, Language.PORTUGUESE)).isNull();
  }

  /** The answer writer reads names, not codes it could cite. */
  @Test
  void giveTheWriterTheNameOfEachGame() {
    GameCatalog catalog = new GameCatalog(executor());
    QueryResult rows =
        new QueryResult(
            List.of(column("Jogo", "VARCHAR"), column("Jogador", "VARCHAR")),
            List.of(List.of(GAME, "Tutsz")),
            Set.of());
    QueryResult numbers =
        new QueryResult(List.of(column("n", "BIGINT")), List.of(List.of(1L)), Set.of());

    assertThat(catalog.withNames(rows, Language.PORTUGUESE).rows())
        .containsExactly(
            List.of("FURIA x LØS · CBLOL 2026 Split 2 Playoffs, final · jogo 5", "Tutsz"));
    assertThat(catalog.withNames(numbers, Language.PORTUGUESE)).isSameAs(numbers);
  }

  @Test
  void findsNothingForUnknownOrMalformedIds() {
    GameCatalog catalog = new GameCatalog(executor());

    assertThat(catalog.find("LOLTMNT01_1")).isNull();
    assertThat(catalog.find("x' OR 1=1")).isNull();
    assertThat(catalog.find(null)).isNull();
  }

  @Test
  void loadsOnceAndTriesAgainAfterAFailure() {
    AtomicInteger calls = new AtomicInteger();
    GameCatalog catalog = new GameCatalog(executor(calls, 1));

    assertThat(catalog.find(GAME)).isNull();
    assertThat(catalog.find(GAME)).isNotNull();
    assertThat(catalog.find(GAME)).isNotNull();
    assertThat(calls).hasValue(2);
  }
}
