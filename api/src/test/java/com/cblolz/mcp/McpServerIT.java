package com.cblolz.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.TestDatabase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.modelcontextprotocol.client.McpClient;
import io.modelcontextprotocol.client.McpSyncClient;
import io.modelcontextprotocol.client.transport.HttpClientStreamableHttpTransport;
import io.modelcontextprotocol.spec.McpSchema.CallToolRequest;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import io.modelcontextprotocol.spec.McpSchema.TextContent;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * The MCP server as an assistant sees it: the SDK's own client over HTTP, the real worker process
 * and the fixture database. Without the switch, {@code /mcp} does not exist (AskApiIT).
 */
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {"mcp.enabled=true", "llm.api-key="})
@ExtendWith(OutputCaptureExtension.class)
class McpServerIT {

  private static final ObjectMapper JSON = new ObjectMapper();

  @LocalServerPort private int port;

  private final HttpClient http = HttpClient.newHttpClient();
  private McpSyncClient client;

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    registry.add("query.database", () -> TestDatabase.fixture().toString());
  }

  @BeforeEach
  void connect() {
    client =
        McpClient.sync(
                HttpClientStreamableHttpTransport.builder("http://localhost:" + port)
                    .endpoint("/mcp")
                    .build())
            .requestTimeout(Duration.ofSeconds(60))
            .build();
  }

  @AfterEach
  void disconnect() {
    client.close();
  }

  private CallToolResult run(String sql) {
    return client.callTool(
        CallToolRequest.builder("run_query").arguments(Map.of("sql", sql)).build());
  }

  private static String text(CallToolResult result) {
    return ((TextContent) result.content().get(0)).text();
  }

  private HttpResponse<String> post(String body, String... headers) throws Exception {
    HttpRequest.Builder request =
        HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/mcp"))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body));
    if (headers.length > 0) {
      request.headers(headers);
    }
    return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
  }

  @Test
  void anAssistantReadsTheSchemaAndQueries() throws Exception {
    client.initialize();
    assertThat(client.listTools().tools())
        .allSatisfy(tool -> {
          assertThat(tool.annotations().readOnlyHint()).isTrue();
          assertThat(tool.annotations().destructiveHint()).isFalse();
          assertThat(tool.annotations().openWorldHint()).isFalse();
        })
        .extracting(tool -> tool.name())
        .containsExactly("get_schema", "run_query");

    String schema =
        text(client.callTool(CallToolRequest.builder("get_schema").arguments(Map.of()).build()));
    assertThat(schema).contains("## games: ", "- duration_seconds INTEGER: ", "CC BY-SA 3.0");

    CallToolResult result =
        run(
            "SELECT id, 65 AS second_of_the_play, to_seconds(duration_seconds) AS duration"
                + " FROM games");
    assertThat(result.isError()).isFalse();
    JsonNode body = JSON.readTree(text(result));
    String id = body.path("rows").get(0).get(0).asText();
    assertThat(body.path("columns").get(0).asText()).isEqualTo("id");
    assertThat(body.path("rows").get(0).get(2).asText()).matches("00:\\d\\d:\\d\\d");
    assertThat(body.has("notes")).isFalse();
    JsonNode replay = body.path("replays").get(0);
    assertThat(replay.path("game").asText()).contains(" vs ");
    assertThat(replay.path("time").asText()).isEqualTo("1:05");
    assertThat(replay.path("url").asText())
        .isEqualTo("https://cblolz.netlify.app/?jogo=" + id + "&t=65");
  }

  /** An assistant copies them: one that does not run teaches it wrong SQL. */
  @Test
  void theExamplesOfTheGuideRun() {
    client.initialize();
    String guide =
        text(client.callTool(CallToolRequest.builder("get_schema").arguments(Map.of()).build()));
    List<String> examples =
        Pattern.compile("(?ms)^Example: .*?^(SELECT .*?)\\n\\n")
            .matcher(guide.substring(0, guide.indexOf("# Tables")))
            .results()
            .map(match -> match.group(1))
            .toList();

    assertThat(examples).hasSize(2);
    assertThat(examples).allSatisfy(sql -> assertThat(run(sql).isError()).as(sql).isFalse());
  }

  /** What a visitor asks is theirs: the log says what was wrong, never with what. */
  @Test
  void aRefusedQueryIsExplainedToTheAssistantAndNotQuotedInTheLog(CapturedOutput log)
      throws Exception {
    client.initialize();

    CallToolResult refused = run("SELECT getenv('CANARY_ONE') AS canary_alias");
    CallToolResult failed = run("SELECT CAST('CANARY_TWO' AS INTEGER) AS n");

    assertThat(refused.isError()).isTrue();
    assertThat(text(refused)).contains("The function getenv is not allowed");
    assertThat(failed.isError()).isTrue();
    assertThat(text(failed)).contains("Conversion");
    // The worker's log arrives on its own thread.
    long deadline = System.nanoTime() + Duration.ofSeconds(10).toNanos();
    while (!log.getAll().contains("Query failed") && System.nanoTime() < deadline) {
      Thread.sleep(20);
    }
    assertThat(log.getAll())
        .contains("Query rejected: FUNCTION", "Query failed (ERROR): DUCKDB")
        .doesNotContain("CANARY", "canary_alias");
  }

  @Test
  void badRequestsShowNothingOfTheServer(CapturedOutput log) throws Exception {
    HttpResponse<String> bad = post("{}", "Accept", "application/json");
    assertThat(bad.statusCode()).isEqualTo(400);
    assertThat(bad.body()).doesNotContain("stackTrace", "io.modelcontextprotocol", ".java");

    String both = "application/json, text/event-stream";
    HttpResponse<String> forged =
        post(
            """
            {"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25",\
            "capabilities":{},"clientInfo":{"name":"x\\n2027-01-01 FORGED LINE","version":"1"}}}\
            """,
            "Accept",
            both);
    assertThat(forged.statusCode()).isEqualTo(200);
    assertThat(log.getAll()).doesNotContain("FORGED LINE");

    // Refused inside the SDK, before any tool: it would send its own exception's message.
    for (String malformed :
        List.of(
            "null",
            """
            {"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"run_query","arguments":"x"}}\
            """,
            """
            {"jsonrpc":"2.0","id":1,"method":"tools/call"}\
            """,
            """
            {"jsonrpc":"2.0","id":1,"method":"initialize"}\
            """)) {
      assertThat(post(malformed, "Accept", both).body())
          .contains(McpConfiguration.INTERNAL)
          .doesNotContain("java", "McpSchema", "null");
    }

    assertThat(post("x".repeat(9000), "Accept", both).statusCode()).isEqualTo(413);
  }

  /** What an assistant tries first, to open a stream this server does not have. */
  @Test
  void aStreamIsRefusedWithoutAnErrorInTheLog(CapturedOutput log) throws Exception {
    HttpResponse<String> response =
        http.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/mcp"))
                .header("Accept", "text/event-stream")
                .build(),
            HttpResponse.BodyHandlers.ofString());

    assertThat(response.statusCode()).isEqualTo(405);
    assertThat(JSON.readTree(response.body()).path("error").asText())
        .isEqualTo("METHOD_NOT_ALLOWED");
    assertThat(log.getAll()).doesNotContain("No acceptable representation");
  }

  /** A page of another site must not query through its visitor's browser. */
  @Test
  void aBrowserPageCannotCallIt() throws Exception {
    HttpResponse<String> response =
        post(
            "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}",
            "Accept",
            "application/json, text/event-stream",
            "Origin",
            "https://evil.example");

    assertThat(response.statusCode()).isEqualTo(403);
    assertThat(JSON.readTree(response.body()).path("error").asText())
        .isEqualTo("ORIGIN_NOT_ALLOWED");
  }
}
