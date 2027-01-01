package com.cblolz.query;

/**
 * Runs generated SQL and describes what it may read. In the app this is {@link SafeQueryExecutor}
 * (a separate process with an operating-system memory cap); {@link QueryEngine} runs in the current
 * process and is meant for the worker itself and for tests.
 */
public interface SqlExecutor {

  /**
   * @throws QueryRejectedException if the SQL may not run
   * @throws QueryFailedException if it ran and failed, timed out, ran out of memory, or found no
   *     free slot
   */
  QueryResult run(String sql);

  /**
   * Like {@link #run}, for SQL a visitor's own assistant wrote (MCP): the log gets only the codes
   * of its problems, never its text nor DuckDB's message, which quotes it.
   */
  default QueryResult runUnlogged(String sql) {
    throw new UnsupportedOperationException("No unlogged queries here");
  }

  /**
   * Runs one of the app's own queries with {@code argument} bound (never LLM text as SQL).
   *
   * @param argument null for a query that takes none
   * @throws QueryFailedException as {@link #run}
   */
  default QueryResult runFixed(FixedQuery query, String argument) {
    throw new UnsupportedOperationException("No fixed queries here");
  }

  /** Runs one of the app's own queries that takes no argument. */
  default QueryResult runFixed(FixedQuery query) {
    return runFixed(query, null);
  }

  /**
   * @throws QueryFailedException of kind UNAVAILABLE if the database cannot be opened
   */
  DatabaseSchema schema();

  /**
   * The most rows {@link #run} returns ({@code query.max-rows}). The analyst shows the model up to
   * this many rows and accepts up to this many list items, so the API never sends a row the answer
   * could not cite: one setting, not three numbers to keep equal.
   */
  int maxRows();
}
