package com.cblolz.query;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.cblolz.analyst.QueryFeedback;
import java.sql.Connection;
import java.util.List;
import org.junit.jupiter.api.Test;

/** RT-010, BB-002: a query DuckDB expects to be huge never holds the worker until its deadline. */
class PlanCostTest {

  @Test
  void aCrossJoinOfEveryRowIsRefusedBeforeItRuns() throws Exception {
    QueryProperties limits = QueryTestSupport.limits();
    try (ReadOnlyDatabase database = new ReadOnlyDatabase(limits)) {
      QueryEngine engine = new QueryEngine(database, new SqlValidator(10_000, 64), limits);

      assertThatThrownBy(() ->
              engine.run(
                  "SELECT count(*) FROM player_frames a, player_frames b, player_frames c,"
                      + " player_frames d"))
          .isInstanceOfSatisfying(
              QueryRejectedException.class,
              e -> assertThat(QueryFeedback.forModel(e)).contains("linhas demais", "game_id"));
      assertThat(engine.run("SELECT count(*) FROM player_frames a, games g").rows()).hasSize(1);
    }
  }

  /** RT-010: each of these took a worker with it, collecting a whole table into one text. */
  @Test
  void aWholeTableIsNotCollectedIntoOneText() throws Exception {
    QueryProperties limits = QueryTestSupport.limits();
    try (ReadOnlyDatabase database = new ReadOnlyDatabase(limits)) {
      QueryEngine engine = new QueryEngine(database, new SqlValidator(10_000, 64), limits);

      for (String collect :
          List.of(
              "length(string_agg(a.role, ''))",
              "len(list(a.role))",
              "len(array_agg(a.role ORDER BY a.minute))")) {
        assertThatThrownBy(
                () -> engine.run("SELECT " + collect + " FROM player_frames a, player_frames b"))
            .as(collect)
            .isInstanceOfSatisfying(
                QueryRejectedException.class,
                e -> assertThat(QueryFeedback.forModel(e)).contains("string_agg", "agrupe"));
      }
      assertThat(
              engine
                  .run("SELECT game_id, string_agg(role, ', ') FROM player_game_stats GROUP BY 1")
                  .rows())
          .hasSize(1);
    }
  }

  @Test
  void crossesInsideCrossesMultiply() throws Exception {
    try (ReadOnlyDatabase database = new ReadOnlyDatabase(QueryTestSupport.limits());
        Connection connection = database.connect()) {
      double frames = PlanCost.steps(connection, "SELECT minute FROM player_frames").largest;
      double three =
          PlanCost.steps(
                  connection,
                  "SELECT count(*) FROM player_frames a, player_frames b, player_frames c")
              .largest;

      assertThat(frames).isGreaterThan(300);
      assertThat(three).isEqualTo(frames * frames * frames);
    }
  }
}
