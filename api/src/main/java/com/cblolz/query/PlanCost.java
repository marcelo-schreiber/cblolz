package com.cblolz.query;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Set;

/**
 * Refuses, before it runs, a query that DuckDB itself expects to go through far more rows than any
 * question about these tables needs: tables crossed without a key, which would hold the worker
 * until its deadline (RT-010, BB-002). The numbers are DuckDB's estimates, so this only saves time:
 * a query they miss still meets the statement timeout and the memory cap.
 */
final class PlanCost {

  /**
   * Rows of one step of the plan. Over the 1,134 different queries of the eval reports (2026-12-23)
   * the largest estimate was 118 million, for a query that runs in 37 ms (estimates can be far too
   * high); the attacks that ran until the deadline start at 230 million, most above 500 million.
   */
  static final double MAX_ROWS = 500_000_000;

  /** Joins that compare every row of one side with every row of the other. */
  private static final Set<String> PAIRWISE =
      Set.of("CROSS_PRODUCT", "NESTED_LOOP_JOIN", "BLOCKWISE_NL_JOIN");

  private PlanCost() {}

  /**
   * @param sql validated SQL (it is planned, not run)
   * @throws QueryRejectedException if a step of its plan passes {@link #MAX_ROWS}
   */
  static void check(Connection connection, String sql) throws SQLException {
    if (largestStep(connection, sql) > MAX_ROWS) {
      throw new QueryRejectedException(QueryProblem.Code.TOO_MANY_ROWS);
    }
  }

  /** The most rows a step of the plan of {@code sql} goes through, as DuckDB estimates them. */
  static double largestStep(Connection connection, String sql) throws SQLException {
    String plan;
    try (Statement statement = connection.createStatement();
        ResultSet rs = statement.executeQuery("EXPLAIN (FORMAT JSON) " + sql)) {
      plan = rs.next() ? rs.getString(2) : "[]";
    }
    try {
      double[] largest = {0};
      for (JsonNode root : WorkerProtocol.JSON.readTree(plan)) {
        rows(root, largest);
      }
      return largest[0];
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("DuckDB's plan is not JSON", e);
    }
  }

  /** The rows that come out of {@code step}; {@code largest} keeps the most any step handles. */
  private static double rows(JsonNode step, double[] largest) {
    double most = 1;
    double pairs = 1;
    for (JsonNode child : step.path("children")) {
      double rows = rows(child, largest);
      most = Math.max(most, rows);
      pairs *= Math.max(1, rows);
    }
    boolean pairwise = PAIRWISE.contains(step.path("name").asText().strip());
    // Not every step has an estimate (a cross product inside another has none).
    String estimate = step.path("extra_info").path("Estimated Cardinality").asText("");
    double out =
        estimate.matches("\\d{1,300}") ? Double.parseDouble(estimate) : pairwise ? pairs : most;
    largest[0] = Math.max(largest[0], Math.max(out, pairwise ? pairs : 0));
    return out;
  }
}
