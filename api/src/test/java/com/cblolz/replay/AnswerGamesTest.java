package com.cblolz.replay;

import static com.cblolz.replay.GameCatalogTest.GAME;
import static com.cblolz.replay.GameCatalogTest.column;
import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.query.QueryResult;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class AnswerGamesTest {

  private final GameCatalog catalog = new GameCatalog(GameCatalogTest.executor());

  private static QueryResult result(List<QueryResult.Column> columns, List<?>... rows) {
    return new QueryResult(
        columns, Arrays.stream(rows).map(r -> List.<Object>copyOf(r)).toList(), Set.of());
  }

  @Test
  void findsTheColumnOfGameIdsAndTheSecondOfThePlay() {
    QueryResult rows =
        result(
            List.of(
                column("Jogador", "VARCHAR"),
                column("jogo_id", "VARCHAR"),
                column("Segundo do lance", "INTEGER")),
            List.of("Tutsz", GAME, 448));

    AnswerGames games = AnswerGames.of(rows, catalog);

    assertThat(games.column()).isEqualTo("jogo_id");
    assertThat(games.rows())
        .containsExactly(
            new AnswerGames.Row(
                GAME, "FURIA x LØS · CBLOL 2026 Split 2 Playoffs, final · jogo 5", 448, true));
  }

  @Test
  void leavesOutAMomentOutsideTheGame() {
    QueryResult rows =
        result(
            List.of(column("jogo", "VARCHAR"), column("segundo_do_lance", "INTEGER")),
            List.of(GAME, 99_999));

    assertThat(AnswerGames.of(rows, catalog).rows().getFirst().t()).isNull();
  }

  @Test
  void findsNothingUnlessEveryRowIsAKnownGame() {
    QueryResult mixed =
        result(List.of(column("jogo", "VARCHAR")), List.of(GAME), List.of("LOLTMNT01_1"));
    QueryResult names = result(List.of(column("Jogador", "VARCHAR")), List.of("Tutsz"));

    assertThat(AnswerGames.of(mixed, catalog)).isNull();
    assertThat(AnswerGames.of(names, catalog)).isNull();
    assertThat(AnswerGames.of(null, catalog)).isNull();
    assertThat(AnswerGames.normalize("  Segundo do Lançe! ")).isEqualTo("segundo_do_lance");
  }
}
