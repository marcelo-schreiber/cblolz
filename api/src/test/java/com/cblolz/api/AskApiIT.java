package com.cblolz.api;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.TestDatabase;
import com.cblolz.analyst.FakeLlmServer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.Socket;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * The whole path over HTTP: the real app on a random port, the real worker process over the fixture
 * database, and a fake LLM provider. No network.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AskApiIT {

  private static final FakeLlmServer LLM;

  static {
    try {
      LLM = new FakeLlmServer();
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }

  private static final ObjectMapper JSON = new ObjectMapper();
  private final HttpClient http = HttpClient.newHttpClient();

  @LocalServerPort private int port;

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    registry.add("query.database", () -> TestDatabase.fixture().toString());
    registry.add("llm.base-url", LLM::baseUrl);
    registry.add("llm.api-key", () -> "sk-test-key");
    registry.add("llm.retry-backoff", () -> "10ms");
    registry.add("api.client-ip", () -> "x-forwarded-for-last");
    registry.add("api.per-minute", () -> "3");
    registry.add("api.per-hour", () -> "3");
  }

  @AfterAll
  static void stop() {
    LLM.close();
  }

  private static String textReply(String text) {
    return "{\"text\": %s, \"items\": null}".formatted(JSON.valueToTree(text));
  }

  private static String sqlReply(String sql) {
    return "{\"sql\": %s, \"assumptions\": [\"Considerei todos os jogos.\"], \"cannot_answer\": null}"
        .formatted(JSON.valueToTree(sql));
  }

  private HttpResponse<String> post(String ip, HttpRequest.BodyPublisher body) throws Exception {
    return http.send(
        HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/ask"))
            .header("Content-Type", "application/json")
            .header("X-Forwarded-For", ip)
            .POST(body)
            .build(),
        HttpResponse.BodyHandlers.ofString());
  }

  private HttpResponse<String> ask(String ip, String question) throws Exception {
    String body = JSON.writeValueAsString(java.util.Map.of("question", question));
    return post(ip, HttpRequest.BodyPublishers.ofString(body));
  }

  private static JsonNode json(HttpResponse<String> response) throws IOException {
    return JSON.readTree(response.body());
  }

  @Test
  void answersAQuestionWithTheRowsOfTheDatabase() throws Exception {
    LLM.thenContent(sqlReply("SELECT count(*) AS games FROM games"))
        .thenContent(textReply("Houve 1 jogo."));

    HttpResponse<String> response = ask("10.0.0.1", "Quantos jogos houve?");

    assertThat(response.statusCode()).isEqualTo(200);
    JsonNode body = json(response);
    assertThat(body.path("answer").asText()).isEqualTo("Houve 1 jogo.");
    // The SQL stays on the server.
    assertThat(body.has("sql")).isFalse();
    assertThat(body.path("items").isArray()).isTrue();
    assertThat(body.path("data").path("columns").get(0).asText()).isEqualTo("games");
    assertThat(body.path("data").path("rows").get(0).get(0).asInt()).isOne();
    assertThat(body.path("assumptions").get(0).asText()).contains("todos os jogos");
  }

  /** Off unless MCP_ENABLED: see com.cblolz.mcp.McpServerIT for the server itself. */
  @Test
  void theMcpServerDoesNotExistByDefault() throws Exception {
    HttpResponse<String> response =
        http.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/mcp"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("{}"))
                .build(),
            HttpResponse.BodyHandlers.ofString());

    assertThat(response.statusCode()).isEqualTo(404);
  }

  /** After a start, in the background: the test's app asked as soon as it was ready. */
  @Test
  void theDaysSpendingIsAskedOnceAtTheStart() throws Exception {
    long deadline = System.nanoTime() + java.time.Duration.ofSeconds(10).toNanos();
    while (LLM.usageRequests().isEmpty() && System.nanoTime() < deadline) {
      Thread.sleep(20);
    }

    assertThat(LLM.usageRequests())
        .singleElement()
        .asString()
        .matches("Bearer sk-test-key limit=1&from=\\d{4}-\\d\\d-\\d\\dT00:00:00Z");
  }

  @Test
  void aForbiddenSqlIsCorrectedBeforeAnswering() throws Exception {
    int before = LLM.requests().size();
    LLM.thenContent(sqlReply("SELECT getenv('HOME') AS home"))
        .thenContent(sqlReply("SELECT count(*) AS teams FROM teams"))
        .thenContent(textReply("São 2 times."));

    HttpResponse<String> response = ask("10.0.0.2", "Quantos times?");

    assertThat(response.statusCode()).isEqualTo(200);
    assertThat(json(response).path("answer").asText()).isEqualTo("São 2 times.");
    assertThat(LLM.requests().size() - before).isEqualTo(3);
    // The correction request carried the validator's reason, not the environment.
    assertThat(LLM.requests().get(before + 1).body().toString()).contains("getenv");
  }

  @Test
  void eachClientIpHasItsLimit() throws Exception {
    String refusal = "{\"sql\": null, \"assumptions\": [], \"cannot_answer\": \"Fora do banco.\"}";
    for (int i = 0; i < 3; i++) {
      LLM.thenContent(refusal);
      assertThat(ask("10.0.0.3", "Quem ganhou em 2024?").statusCode()).isEqualTo(200);
    }
    int before = LLM.requests().size();

    HttpResponse<String> limited = ask("10.0.0.3", "Quem ganhou em 2024?");

    assertThat(limited.statusCode()).isEqualTo(429);
    assertThat(json(limited).path("error").asText()).isEqualTo("RATE_LIMITED");
    assertThat(limited.headers().firstValue("Retry-After")).isPresent();
    assertThat(LLM.requests()).hasSize(before);
    // A forged first hop is still the same client.
    assertThat(ask("6.6.6.6, 10.0.0.3", "Oi?").statusCode()).isEqualTo(429);
  }

  private HttpResponse<String> fromOrigin(String origin, String path, String body)
      throws Exception {
    HttpRequest.Builder request =
        HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
            .header("Origin", origin)
            .header("X-Forwarded-For", "10.0.0.9");
    if (body == null) {
      request.GET();
    } else {
      request
          .header("Content-Type", "application/json")
          .POST(HttpRequest.BodyPublishers.ofString(body));
    }
    return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
  }

  @Test
  void theSiteReadsEveryAnswerOfTheApiAndOtherSitesNone() throws Exception {
    String site = "https://cblolz.netlify.app";
    HttpResponse<String> status = fromOrigin(site, "/api/status", null);
    HttpResponse<String> tooLarge =
        fromOrigin(site, "/api/ask", "{\"question\": \"" + "x".repeat(9000) + "\"}");
    HttpResponse<String> missing = fromOrigin(site, "/api/nothing", null);

    assertThat(status.statusCode()).isEqualTo(200);
    assertThat(tooLarge.statusCode()).isEqualTo(413);
    assertThat(missing.statusCode()).isEqualTo(404);
    for (HttpResponse<String> response : java.util.List.of(status, tooLarge, missing)) {
      assertThat(response.headers().firstValue("Access-Control-Allow-Origin")).hasValue(site);
    }

    int before = LLM.requests().size();
    HttpResponse<String> evil =
        fromOrigin("https://evil.example", "/api/ask", "{\"question\": \"Quantos jogos?\"}");

    assertThat(evil.statusCode()).isEqualTo(403);
    assertThat(json(evil).path("error").asText()).isEqualTo("ORIGIN_NOT_ALLOWED");
    assertThat(evil.headers().firstValue("Access-Control-Allow-Origin")).isEmpty();
    assertThat(LLM.requests()).hasSize(before);
  }

  @Test
  void anLlmWithoutCreditIsUnavailable() throws Exception {
    LLM.thenStatus(402);

    HttpResponse<String> response = ask("10.0.0.4", "Quantos jogos?");

    assertThat(response.statusCode()).isEqualTo(503);
    assertThat(json(response).path("error").asText()).isEqualTo("UNAVAILABLE");
    assertThat(response.body()).doesNotContain("402", "sk-test-key");
  }

  @Test
  void malformedAndOversizedRequestsAreRefused() throws Exception {
    HttpResponse<String> malformed = post("10.0.0.5", HttpRequest.BodyPublishers.ofString("{oops"));
    assertThat(malformed.statusCode()).isEqualTo(400);
    assertThat(json(malformed).path("error").asText()).isEqualTo("INVALID_REQUEST");

    // Chunked (no Content-Length): refused unread.
    byte[] body = "{\"question\": \"Quantos jogos?\"}".getBytes(StandardCharsets.UTF_8);
    HttpResponse<String> chunked =
        post(
            "10.0.0.6",
            HttpRequest.BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(body)));
    assertThat(chunked.statusCode()).isEqualTo(411);

    HttpResponse<String> notFound =
        http.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/nothing")).build(),
            HttpResponse.BodyHandlers.ofString());
    assertThat(notFound.statusCode()).isEqualTo(404);
    assertThat(json(notFound).path("error").asText()).isEqualTo("NOT_FOUND");
  }

  private HttpResponse<String> get(String path) throws Exception {
    return http.send(
        HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).build(),
        HttpResponse.BodyHandlers.ofString());
  }

  /** The front-end asks whether the worker is up before it lets anyone wait on a question. */
  @Test
  void statusSaysWhenTheWorkerIsReady() throws Exception {
    HttpResponse<String> response = get("/api/status");
    long deadline = System.nanoTime() + java.time.Duration.ofSeconds(30).toNanos();
    while (json(response).path("status").asText().equals("starting")
        && System.nanoTime() < deadline) {
      Thread.sleep(100);
      response = get("/api/status");
    }

    assertThat(response.statusCode()).isEqualTo(200);
    assertThat(response.headers().firstValue("Cache-Control")).hasValue("no-store");
    assertThat(response.body()).isEqualTo("{\"status\":\"ready\"}");
  }

  /** RT-012, RT-013: no Spring Boot error page and no actuator index; the health check stays. */
  @Test
  void errorPageAndActuatorIndexAnswerInTheApiFormat() throws Exception {
    for (String path : new String[] {"/error", "/actuator", "/actuator/env"}) {
      HttpResponse<String> response = get(path);
      assertThat(response.statusCode()).as(path).isEqualTo(404);
      assertThat(json(response).path("error").asText()).as(path).isEqualTo("NOT_FOUND");
      assertThat(response.body()).as(path).doesNotContain("timestamp", "_links", "status");
    }
    HttpResponse<String> health = get("/actuator/health");
    assertThat(health.statusCode()).isEqualTo(200);
    assertThat(json(health).path("status").asText()).isEqualTo("UP");
  }

  /**
   * BB-003: bodies sent a byte at a time. One client keeps few of them, none for long, and a body
   * refused for its size is not waited for either.
   */
  @Test
  void aSlowBodyDoesNotHoldItsConnection() throws Exception {
    List<CompletableFuture<Slow>> sent = new ArrayList<>();
    try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
      for (int i = 0; i < 8; i++) {
        sent.add(
            CompletableFuture.supplyAsync(
                () -> trickle("POST /api/ask", "application/json", "10.0.0.50", LENGTH + 4000, "{"),
                pool));
      }
      CompletableFuture<Slow> tooLarge =
          CompletableFuture.supplyAsync(
              () -> trickle("POST /api/ask", "application/json", "10.0.0.51", LENGTH + 9000, "{"),
              pool);

      List<Slow> results = sent.stream().map(CompletableFuture::join).toList();
      List<Slow> refused = results.stream().filter(r -> r.status().contains(" 429")).toList();
      assertThat(refused).hasSize(8 - RequestBodyFilter.PER_CLIENT);
      assertThat(refused).allSatisfy(r -> assertThat(r.millis()).isLessThan(3000));
      assertThat(results)
          .filteredOn(r -> !refused.contains(r))
          .allSatisfy(r -> {
            assertThat(r.status()).contains(" 408");
            assertThat(r.millis()).isLessThan(RequestBodyFilter.TIME.toMillis() + 3000);
          });
      assertThat(tooLarge.join().status()).contains(" 413");
      assertThat(tooLarge.join().millis()).isLessThan(3000);
    }
  }

  /** BB-003: the ways around the limits above: chunks, Spring's form filter, the health check. */
  @ParameterizedTest
  @CsvSource({
    "POST /api/ask, application/json, Transfer-Encoding: chunked, 411",
    "POST /api/status, application/json, Transfer-Encoding: chunked, 411",
    "POST /x, application/json, Transfer-Encoding: chunked, 411",
    "PUT /api/ask, application/x-www-form-urlencoded, Content-Length: 200000000, 413",
    "GET /actuator/health, application/json, Content-Length: 200000000, 413"
  })
  void aSlowBodyIsNotWaitedForOnAnyPath(String request, String type, String framing, int status) {
    Slow result = trickle(request, type, "10.0.0.52", framing, "0");

    assertThat(result.status()).contains(" " + status);
    assertThat(result.millis()).isLessThan(3000);
  }

  /** The status line, and how long the server kept the connection open. */
  private record Slow(String status, long millis) {}

  private static final String LENGTH = "Content-Length: ";

  /** Sends {@code first} and then a 0 at a time until the server closes the connection. */
  private Slow trickle(String request, String type, String ip, String framing, String first) {
    long start = System.nanoTime();
    try (Socket socket = new Socket("localhost", port)) {
      socket.setSoTimeout(200);
      OutputStream out = socket.getOutputStream();
      out.write(
          ("%s HTTP/1.1\r\nHost: localhost\r\nContent-Type: %s\r\n"
                  + "X-Forwarded-For: %s\r\n%s\r\n\r\n%s")
              .formatted(request, type, ip, framing, first)
              .getBytes(StandardCharsets.US_ASCII));
      StringBuilder response = new StringBuilder();
      while (System.nanoTime() - start < 20_000_000_000L) {
        try {
          int b = socket.getInputStream().read();
          if (b < 0) {
            break;
          }
          response.append((char) b);
        } catch (SocketTimeoutException e) {
          out.write('0');
        } catch (SocketException e) {
          break;
        }
      }
      return new Slow(
          response.toString().lines().findFirst().orElse("no answer"),
          (System.nanoTime() - start) / 1_000_000);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }
}
