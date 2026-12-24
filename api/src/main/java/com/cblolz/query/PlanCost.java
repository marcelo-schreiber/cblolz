package com.cblolz.query;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Refuses, before it runs, a query that DuckDB itself expects to go through far more rows than any
 * question about these tables needs: tables crossed without a key, which would hold the worker
 * until its deadline, or a whole table collected into one text (RT-010, BB-002). The numbers are
 * DuckDB's estimates, so this only saves time: a query they miss still meets the statement timeout
 * and the memory cap.
 */
final class PlanCost {

  /**
   * Rows of one step of the plan. Over the 1,134 different queries of the eval reports (2026-12-23)
   * the largest estimate was 118 million, for a query that runs in 37 ms (estimates can be far too
   * high), and 49 million with the games from 2018 on; the attacks that ran until the deadline
   * start at 230 million, most above 500 million.
   */
  static final double MAX_ROWS = 500_000_000;

  /**
   * Rows whose text or values one aggregate may keep (string_agg, list): each one stays in memory,
   * most of it outside DuckDB's own limit. The same 1,134 queries reach 6,580 (9,307 with the games
   * from 2018 on); the bombs that cost a worker each start at 425,780, a whole table of
   * player_frames.
   */
  static final double MAX_COLLECTED_ROWS = 100_000;

  private static final Pattern COLLECTS =
      Pattern.compile("\\b(?:string_agg|group_concat|list|array_agg)\\(");

  /** Joins that compare every row of one side with every row of the other. */
  private static final Set<String> PAIRWISE =
      Set.of("CROSS_PRODUCT", "NESTED_LOOP_JOIN", "BLOCKWISE_NL_JOIN");

  private PlanCost() {}

  /**
   * @param sql validated SQL (it is planned, not run)
   * @throws QueryRejectedException if a step of its plan passes {@link #MAX_ROWS}, or one that
   *     collects values passes {@link #MAX_COLLECTED_ROWS}
   */
  static void check(Connection connection, String sql) throws SQLException {
    Steps steps = steps(connection, sql);
    if (steps.largest > MAX_ROWS) {
      throw new QueryRejectedException(QueryProblem.Code.TOO_MANY_ROWS);
    }
    if (steps.collected > MAX_COLLECTED_ROWS) {
      throw new QueryRejectedException(QueryProblem.Code.TOO_MANY_COLLECTED);
    }
  }

  /** The most rows any step goes through, and the most one that collects values takes. */
  static final class Steps {
    double largest;
    double collected;
  }

  /** What the plan of {@code sql} goes through, as DuckDB estimates it. */
  static Steps steps(Connection connection, String sql) throws SQLException {
    String plan;
    try (Statement statement = connection.createStatement();
        ResultSet rs = statement.executeQuery("EXPLAIN (FORMAT JSON) " + sql)) {
      plan = rs.next() ? rs.getString(2) : "[]";
    }
    try {
      Steps steps = new Steps();
      for (JsonNode root : WorkerProtocol.JSON.readTree(plan)) {
        rows(root, steps);
      }
      return steps;
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("DuckDB's plan is not JSON", e);
    }
  }

  /** The rows that come out of {@code step}; {@code steps} keeps the most any step handles. */
  private static double rows(JsonNode step, Steps steps) {
    double most = 1;
    double pairs = 1;
    for (JsonNode child : step.path("children")) {
      double rows = rows(child, steps);
      most = Math.max(most, rows);
      pairs *= Math.max(1, rows);
    }
    boolean pairwise = PAIRWISE.contains(step.path("name").asText().strip());
    // Not every step has an estimate (a cross product inside another has none).
    String estimate = step.path("extra_info").path("Estimated Cardinality").asText("");
    double out =
        estimate.matches("\\d{1,300}") ? Double.parseDouble(estimate) : pairwise ? pairs : most;
    steps.largest = Math.max(steps.largest, Math.max(out, pairwise ? pairs : 0));
    if (COLLECTS.matcher(step.path("extra_info").toString()).find()) {
      steps.collected = Math.max(steps.collected, most);
    }
    return out;
  }
}
