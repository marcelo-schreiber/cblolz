package com.cblolz.mcp;

import com.cblolz.Language;
import com.cblolz.analyst.QueryFeedback;
import com.cblolz.query.DatabaseSchema;
import com.cblolz.query.QueryException;
import com.cblolz.query.QueryResult;
import com.cblolz.query.SqlExecutor;
import com.cblolz.replay.AnswerGames;
import com.cblolz.replay.GameCatalog;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.modelcontextprotocol.server.McpStatelessServerFeatures.SyncToolSpecification;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import io.modelcontextprotocol.spec.McpSchema.Tool;
import io.modelcontextprotocol.spec.McpSchema.ToolAnnotations;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The two tools of the MCP server, over the executor the site uses: its validator, worker process
 * and limits are what makes a stranger's SQL safe, and nothing here goes around them. What a
 * visitor sends never reaches the log.
 */
final class McpTools {

  private static final Logger log = LoggerFactory.getLogger(McpTools.class);

  /** Ten times the longest SQL of the evals, and room for it in the 8 KB of a body. */
  static final int MAX_SQL_CHARS = 4000;

  private static final int MAX_REPLAYS = 10;

  static final String INTERNAL = "Internal error. Try again later.";

  private final SqlExecutor executor;
  private final GameCatalog games;
  private final ObjectMapper json;
  private final String guide;
  private final String siteUrl;

  McpTools(
      SqlExecutor executor, GameCatalog games, ObjectMapper json, String guide, String siteUrl) {
    this.executor = executor;
    this.games = games;
    this.json = json;
    this.guide = guide;
    this.siteUrl = siteUrl;
  }

  /** What {@code run_query} answers; a null part is left out. */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  private record Rows(
      List<String> columns, List<List<Object>> rows, List<String> notes, List<Replay> replays) {}

  /**
   * @param time the play's moment as the game's clock shows it, or null for the whole game
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  private record Replay(String game, String time, String url) {}

  List<SyncToolSpecification> all() {
    return List.of(
        tool(
            "get_schema",
            "Get the CBLOL database schema",
            "Tables, columns and rules of the database of CBLOL, the Brazilian League of Legends"
                + " championship: games, drafts, players, teams, titles, awards and"
                + " minute-by-minute events since 2018. Call it once before the first run_query.",
            Map.of("type", "object", "properties", Map.of(), "additionalProperties", false),
            arguments -> schema()),
        tool(
            "run_query",
            "Query CBLOL match data",
            "Runs one read-only DuckDB SELECT on the CBLOL database and returns up to "
                + executor.maxRows()
                + " rows, with replay links when a column holds game ids. Needs the tables and"
                + " rules of get_schema.",
            Map.of(
                "type",
                "object",
                "properties",
                Map.of(
                    "sql",
                    Map.of(
                        "type",
                        "string",
                        "minLength",
                        1,
                        "maxLength",
                        MAX_SQL_CHARS,
                        "description",
                        "One DuckDB SELECT over the tables of get_schema.")),
                "required",
                List.of("sql"),
                "additionalProperties",
                false),
            arguments -> query((String) arguments.get("sql"))));
  }

  private static SyncToolSpecification tool(
      String name,
      String title,
      String description,
      Map<String, Object> input,
      Function<Map<String, Object>, String> body) {
    Tool tool =
        Tool.builder(name, input)
            .title(title)
            .description(description)
            .annotations(
                ToolAnnotations.builder()
                    .title(title)
                    .readOnlyHint(true)
                    .destructiveHint(false)
                    .idempotentHint(true)
                    .openWorldHint(false)
                    .build())
            .build();
    return new SyncToolSpecification(
        tool, (context, request) -> safely(() -> body.apply(request.arguments())));
  }

  /**
   * The SDK sends the client the message of whatever a tool throws: nothing is thrown from here.
   */
  static CallToolResult safely(java.util.function.Supplier<String> body) {
    try {
      return result(body.get(), false);
    } catch (QueryException e) {
      return result(McpFeedback.of(e), true);
    } catch (RuntimeException e) {
      log.error("Unexpected error in an MCP tool", e);
      return result(INTERNAL, true);
    }
  }

  private static CallToolResult result(String text, boolean error) {
    return CallToolResult.builder().addTextContent(text).isError(error).build();
  }

  private String schema() {
    StringBuilder text = new StringBuilder(guide);
    for (DatabaseSchema.Table table : executor.schema().tables()) {
      text.append("\n## ").append(table.name()).append(": ").append(table.comment()).append('\n');
      for (DatabaseSchema.Column column : table.columns()) {
        text.append("- ").append(column.name()).append(' ').append(column.type());
        text.append(": ").append(column.comment()).append('\n');
      }
    }
    return text.toString();
  }

  private String query(String sql) {
    QueryResult result = executor.runUnlogged(sql);
    List<String> notes =
        result.truncations().stream()
            .sorted()
            .map(cut -> QueryFeedback.note(cut, Language.ENGLISH))
            .toList();
    try {
      return json.writeValueAsString(
          new Rows(
              result.columns().stream().map(QueryResult.Column::name).toList(),
              result.rows(),
              notes.isEmpty() ? null : notes,
              replays(result)));
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("Rows are always JSON", e);
    }
  }

  private List<Replay> replays(QueryResult result) {
    AnswerGames found = AnswerGames.of(result, games);
    if (found == null) {
      return null;
    }
    return found.rows().stream().distinct().limit(MAX_REPLAYS).map(this::replay).toList();
  }

  private Replay replay(AnswerGames.Row row) {
    String url = siteUrl + "/?jogo=" + row.id();
    String name = games.find(row.id()).englishLabel();
    return row.t() == null
        ? new Replay(name, null, url)
        : new Replay(name, "%d:%02d".formatted(row.t() / 60, row.t() % 60), url + "&t=" + row.t());
  }
}
