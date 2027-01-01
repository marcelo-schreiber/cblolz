package com.cblolz.mcp;

import com.cblolz.query.QueryException;
import com.cblolz.query.QueryProblem;
import java.time.Duration;
import java.util.stream.Collectors;

/**
 * Words a query's {@link QueryProblem}s in English, for the visitor's assistant to fix its SQL. The
 * site's own sentences ({@code analyst.QueryFeedback}) are part of its prompt, in Portuguese, and
 * speak of it.
 */
final class McpFeedback {

  static final int MAX_CHARS = 1000;

  private McpFeedback() {}

  static String of(QueryException e) {
    String text =
        e.problems().stream().map(McpFeedback::of).distinct().collect(Collectors.joining(" "));
    return text.length() <= MAX_CHARS ? text : text.substring(0, MAX_CHARS) + "…";
  }

  static String of(McpLimits.Refused refused) {
    String wait = wait(refused.retryAfter());
    return switch (refused.reason()) {
      case BUSY -> "The server is busy with other queries. Try again in %s.".formatted(wait);
      case EVERYONE ->
          ("This free server is at its limit for everyone. Try again in %s, or tell the user so if"
                  + " that is too long.")
              .formatted(wait);
      case CLIENT -> "Too many queries. Try again in %s.".formatted(wait);
      case BACKOFF ->
          "A recent query used too much time or memory. Try again in %s, with a lighter query."
              .formatted(wait);
      case SAME_QUERY ->
          "This same query used too much time or memory a while ago. Filter or aggregate first.";
    };
  }

  private static String wait(Duration time) {
    long seconds = time.toSeconds() + 1;
    return seconds < 120 ? seconds + " seconds" : (seconds + 59) / 60 + " minutes";
  }

  static String of(QueryProblem p) {
    return switch (p.code()) {
      case EMPTY -> "The query is empty.";
      case TOO_LONG ->
          "The query has %s characters; the maximum is %s.".formatted(p.arg(0), p.arg(1));
      case NOT_SELECT -> "Only a read-only SELECT is allowed.";
      case STATEMENT_COUNT -> "Send exactly one SELECT; %s came.".formatted(p.arg(0));
      case TOP_NODE -> "Only a SELECT is allowed (this is a %s).".formatted(p.arg(0));
      case TOO_DEEP -> "The query is nested too deeply; simplify it.";
      case SHOW ->
          "SHOW, DESCRIBE and SUMMARIZE are not allowed; get_schema has every table and column.";
      case FROM_KIND ->
          "This kind of FROM (%s) is not allowed; use tables, subqueries, joins or unnest."
              .formatted(p.arg(0));
      case TABLE_FUNCTION ->
          "The table function %s is not allowed; read only the tables of get_schema (unnest is fine)."
              .formatted(p.arg(0));
      case RECURSIVE_CTE -> "WITH RECURSIVE is not allowed.";
      case NOT_MATERIALIZED_CTE -> "NOT MATERIALIZED is not allowed; use a plain WITH.";
      case TABLE -> "The table %s does not exist or is not allowed.".formatted(p.arg(0));
      case FUNCTION ->
          ("The function %s is not allowed; use common aggregates, window, math, text, date and"
                  + " list functions.")
              .formatted(p.arg(0));
      case EXPRESSION ->
          ("The expression %s is not allowed; use columns, constants, comparisons, CASE, CAST,"
                  + " subqueries and the allowed functions.")
              .formatted(p.arg(0));
      case ALIAS_TOO_LONG -> "An alias has at most %s characters.".formatted(p.arg(0));
      case ALIASES_TOO_LONG ->
          "All aliases together have at most %s characters; use fewer or shorter ones."
              .formatted(p.arg(0));
      case LITERAL_TOO_LONG ->
          "A quoted text has at most %s characters; match names with a short piece and LIKE."
              .formatted(p.arg(0));
      case LITERALS_TOO_LONG ->
          ("All quoted texts together have at most %s characters. Do not write labels in the SQL:"
                  + " return codes or numbers and name them in your answer.")
              .formatted(p.arg(0));
      // DuckDB's own text, already filtered by format (DuckDbError).
      case DUCKDB -> p.arg(0);
      case QUALIFY_PLACEMENT ->
          "QUALIFY goes after GROUP BY and HAVING and before ORDER BY and LIMIT.";
      case DUCKDB_OPAQUE ->
          "The database could not run this query (internal error); write it another way.";
      case TOO_MANY_ROWS ->
          "The query would go through too many rows. Join on the keys (game_id, team_id,"
              + " player_id) and filter before joining.";
      case TOO_MANY_COLLECTED ->
          "string_agg or list would collect too many rows. Filter or group first, or return one row"
              + " per item.";
      case ADDRESS ->
          "The result has a web address that is not in the database. Return only what the tables"
              + " hold and name each computed column with AS.";
      case MEMORY ->
          "The query used too much memory and was stopped. Filter or aggregate first; do not send"
              + " it again as it is.";
      case TIMEOUT ->
          ("The query passed %s s and was stopped. Filter or aggregate first; do not send it again"
                  + " as it is.")
              .formatted(p.arg(0));
      case WORKER_DIED ->
          "The query stopped the database process, probably for memory. Filter or aggregate first;"
              + " do not send it again as it is.";
      case KILLED_BY_OTHER ->
          "Another query got the database process restarted. Try again in 10 seconds.";
      case NO_SLOT, INTERRUPTED -> "The server is busy. Try again in 10 seconds.";
      case DATABASE_UNAVAILABLE -> "The database is not available now. Try again in a minute.";
      case INTERNAL -> McpTools.INTERNAL;
    };
  }
}
