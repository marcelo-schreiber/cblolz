package com.cblolz.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.cblolz.TestDatabase;
import com.cblolz.query.DatabaseSchema;
import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryEngine;
import com.cblolz.query.QueryFailedException;
import com.cblolz.query.QueryProblem;
import com.cblolz.query.QueryResult;
import com.cblolz.query.ReadOnlyDatabase;
import com.cblolz.query.SqlExecutor;
import com.cblolz.query.SqlValidator;
import com.cblolz.replay.ReplayService;
import com.cblolz.replay.ReplayServiceTest;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class ReplayControllerTest {

  private static ReadOnlyDatabase database;
  private static MockMvc mvc;

  @BeforeAll
  static void open() throws Exception {
    var limits = ReplayServiceTest.limits(TestDatabase.fixture());
    database = new ReadOnlyDatabase(limits);
    mvc = mvc(new QueryEngine(database, new SqlValidator(10_000, 64), limits));
  }

  @AfterAll
  static void close() throws Exception {
    database.close();
  }

  private static MockMvc mvc(SqlExecutor executor) {
    return MockMvcBuilders.standaloneSetup(
            new ReplayController(new ReplayService(executor, new ObjectMapper(), 2)))
        .setControllerAdvice(new ApiExceptionHandler(Clock.systemUTC()))
        .build();
  }

  @Test
  void sendsTheReplayOfAGameForAnHour() throws Exception {
    mvc.perform(get("/api/games/LOLTMNT01_191597/replay"))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "max-age=3600, public"))
        .andExpect(jsonPath("$.game.id").value("LOLTMNT01_191597"))
        .andExpect(jsonPath("$.players.length()").value(10));
  }

  @Test
  void anUnknownOrMalformedGameIsNotFound() throws Exception {
    mvc.perform(get("/api/games/LOLTMNT01_1/replay"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.error").value("NOT_FOUND"));
    mvc.perform(get("/api/games/a'b/replay")).andExpect(status().isNotFound());
  }

  @Test
  void aBusyWorkerIsABusyServer() throws Exception {
    SqlExecutor busy =
        new SqlExecutor() {
          @Override
          public QueryResult run(String sql) {
            throw new UnsupportedOperationException();
          }

          @Override
          public QueryResult runFixed(FixedQuery query, String argument) {
            throw new QueryFailedException(
                QueryFailedException.Kind.BUSY, QueryProblem.of(QueryProblem.Code.NO_SLOT), null);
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

    mvc(busy)
        .perform(get("/api/games/LOLTMNT01_191597/replay"))
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.error").value("BUSY"));
  }
}
