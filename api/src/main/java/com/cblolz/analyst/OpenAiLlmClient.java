package com.cblolz.analyst;

import com.cblolz.analyst.AnalystException.Kind;
import com.cblolz.analyst.LlmProperties.ModelProfile;
import com.cblolz.analyst.LlmProperties.StructuredOutput;
import com.cblolz.analyst.LlmProperties.Thinking;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.MathContext;
import java.net.ConnectException;
import java.net.http.HttpClient;
import java.net.http.HttpConnectTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.retry.RetryListener;
import org.springframework.core.retry.RetryPolicy;
import org.springframework.core.retry.RetryState;
import org.springframework.core.retry.RetryTemplate;
import org.springframework.core.retry.Retryable;
import org.springframework.http.MediaType;
import org.springframework.http.client.ClientHttpResponse;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/**
 * {@link LlmClient} for any OpenAI-compatible provider: one POST to /v1/chat/completions over
 * Spring's RestClient. No SDK: Spring AI 1 does not run on Spring Boot 4, and Spring AI 2 brings
 * OpenAI's (75 MB, and ~50 MB more memory on a 512 MB server). Per model profile: JSON Schema or
 * JSON mode for the SQL; enable_thinking always sent (Gemma turns reasoning off on its own with a
 * response_format when it is missing), plus thinking_budget or reasoning_effort when reasoning is
 * on. Retries only HTTP 429 and 5xx, a few times and briefly; 401 and 402 stop at once, and so do
 * time-outs, which the provider may have billed.
 */
public final class OpenAiLlmClient implements LlmClient {

  private static final Logger log = LoggerFactory.getLogger(OpenAiLlmClient.class);

  /** What the SQL call must return. */
  static final String SQL_SCHEMA =
      """
      {
        "type": "object",
        "properties": {
          "cannot_answer": {"type": ["string", "null"]},
          "rows": {"type": "string", "enum": ["leader", "top", "list", "one"]},
          "sql": {"type": ["string", "null"]},
          "assumptions": {"type": "array", "items": {"type": "string"}}
        },
        "required": ["cannot_answer", "rows", "sql", "assumptions"],
        "additionalProperties": false
      }\
      """;

  /** What the answer call must return: a short text, or a sentence and a list of items. */
  static final String ANSWER_SCHEMA =
      """
      {
        "type": "object",
        "properties": {
          "text": {"type": "string"},
          "items": {
            "type": ["array", "null"],
            "items": {
              "type": "object",
              "properties": {
                "label": {"type": "string"},
                "value": {"type": "string"}
              },
              "required": ["label", "value"],
              "additionalProperties": false
            }
          },
          "chart": {
            "type": ["object", "null"],
            "properties": {
              "type": {"type": "string", "enum": ["bar", "line", "pie", "scatter"]},
              "x": {"type": "string"},
              "y": {"type": "array", "items": {"type": "string"}},
              "series": {"type": ["string", "null"]}
            },
            "required": ["type", "x", "y", "series"],
            "additionalProperties": false
          }
        },
        "required": ["text", "items", "chart"],
        "additionalProperties": false
      }\
      """;

  /** What the call that writes a follow-up in full must return. */
  static final String FOLLOW_UP_SCHEMA =
      """
      {
        "type": "object",
        "properties": {"question": {"type": "string"}},
        "required": ["question"],
        "additionalProperties": false
      }\
      """;

  private static final BigDecimal MILLION = BigDecimal.valueOf(1_000_000);
  private static final ObjectMapper JSON = new ObjectMapper();

  private final LlmProperties properties;
  private final RestClient http;
  private final RetryTemplate retry;

  public OpenAiLlmClient(LlmProperties properties) {
    this.properties = properties;
    this.http = restClient(properties);
    this.retry = retryTemplate(properties);
  }

  @Override
  public LlmReply complete(List<Message> messages, Mode mode) {
    if (!properties.configured()) {
      throw new AnalystException(
          Kind.LLM_MISCONFIGURED, "No API key: set LLM_API_KEY or EMPIRIOLABS_API_KEY");
    }
    long start = System.nanoTime();
    JsonNode response;
    try {
      byte[] body = JSON.writeValueAsBytes(request(messages, mode));
      response = retry.invoke(() -> post(body));
    } catch (HttpFailure e) {
      throw e.toAnalystException();
    } catch (RuntimeException | JsonProcessingException e) {
      // Time-outs, broken connections, unreadable responses: the provider may have run (and billed)
      // the call without the reply arriving, so it counts at its worst case. Not if there never was
      // a connection: an outage would use up the day's budget with nothing billed (PI-014).
      throw new AnalystException(
              Kind.LLM_UNAVAILABLE,
              Kind.LLM_UNAVAILABLE.userMessage(),
              "LLM call failed: " + e.getClass().getSimpleName() + ": " + e.getMessage(),
              e)
          .withCostUsd(neverConnected(e) ? BigDecimal.ZERO : worstCaseCostUsd(messages, mode));
    }
    long millis = Duration.ofNanos(System.nanoTime() - start).toMillis();
    return reply(response, millis, worstCaseCostUsd(messages, mode));
  }

  private JsonNode post(byte[] body) {
    return http.post()
        .uri(properties.baseUrl() + "/v1/chat/completions")
        .headers(headers -> headers.setBearerAuth(properties.apiKey()))
        .contentType(MediaType.APPLICATION_JSON)
        .accept(MediaType.APPLICATION_JSON)
        .body(body)
        .exchange((sent, response) -> {
          if (response.getStatusCode().isError()) {
            throw new HttpFailure(response.getStatusCode().value(), excerpt(response));
          }
          try (InputStream reply = response.getBody()) {
            return JSON.readTree(reply);
          }
        });
  }

  /** The start of the error body (the provider's message; never the request, so no key). */
  private static String excerpt(ClientHttpResponse response) {
    try (InputStream body = response.getBody()) {
      String text = new String(body.readNBytes(300), StandardCharsets.UTF_8);
      return text.replaceAll("\\s+", " ").strip();
    } catch (IOException e) {
      return "(no body)";
    }
  }

  /** Refused, unknown host or no answer to the connection itself: no request was sent. */
  private static boolean neverConnected(Throwable e) {
    for (Throwable cause = e; cause != null; cause = cause.getCause()) {
      if (cause instanceof ConnectException || cause instanceof HttpConnectTimeoutException) {
        return true;
      }
    }
    return false;
  }

  private BigDecimal worstCaseCostUsd(List<Message> messages, Mode mode) {
    return properties.worstCaseCostUsd(properties.model(), PromptTokens.atMost(messages), mode);
  }

  /** The request body: model, messages, limits, output format and reasoning; nothing else, ever. */
  private ObjectNode request(List<Message> messages, Mode mode) throws JsonProcessingException {
    ModelProfile profile = properties.profile();
    boolean thinking = mode == Mode.SQL && properties.thinking() == Thinking.ON;
    ObjectNode body = JSON.createObjectNode();
    body.put("model", properties.model());
    for (Message message : messages) {
      body.withArray("messages")
          .addObject()
          .put("role", message.role().name().toLowerCase(Locale.ROOT))
          .put("content", message.text());
    }
    body.put("max_tokens", properties.maxOutputTokens(mode));
    body.put("temperature", properties.temperature());
    if (properties.seed() != null) {
      body.put("seed", properties.seed());
    }
    body.put("enable_thinking", thinking);
    if (thinking) {
      switch (profile.thinkingLimit()) {
        case BUDGET -> body.put("thinking_budget", properties.thinkingBudget());
        case EFFORT -> body.put("reasoning_effort", properties.reasoningEffort());
        case NONE -> {
          // Nothing to set: the model reasons as long as it wants.
        }
      }
    }
    // Every call returns JSON: the SQL plan, the answer as a text or a list, or a question.
    ObjectNode format = body.putObject("response_format");
    if (profile.structuredOutput() == StructuredOutput.JSON_SCHEMA) {
      format
          .put("type", "json_schema")
          .putObject("json_schema")
          .put("name", schemaName(mode))
          .put("strict", true)
          .set("schema", JSON.readTree(schema(mode)));
    } else {
      format.put("type", "json_object");
    }
    return body;
  }

  private static String schemaName(Mode mode) {
    return switch (mode) {
      case SQL -> "sql_plan";
      case ANSWER -> "answer";
      case FOLLOW_UP -> "follow_up";
    };
  }

  private static String schema(Mode mode) {
    return switch (mode) {
      case SQL -> SQL_SCHEMA;
      case ANSWER -> ANSWER_SCHEMA;
      case FOLLOW_UP -> FOLLOW_UP_SCHEMA;
    };
  }

  /**
   * @param unknownCostUsd what the call counts as when the provider does not say its tokens
   */
  private LlmReply reply(JsonNode response, long millis, BigDecimal unknownCostUsd) {
    JsonNode usage = response.path("usage");
    int prompt = usage.path("prompt_tokens").asInt();
    int completion = usage.path("completion_tokens").asInt();
    int cached = usage.path("prompt_tokens_details").path("cached_tokens").asInt();
    int reasoning = usage.path("completion_tokens_details").path("reasoning_tokens").asInt();
    return new LlmReply(
        response.path("choices").path(0).path("message").path("content").asText(""),
        prompt,
        cached,
        completion,
        reasoning,
        prompt > 0 && cached >= 0 && completion >= 0
            ? cost(prompt, cached, completion)
            : unknownCostUsd,
        millis,
        properties.model());
  }

  /** Estimated from the tokens and the profile's prices (US$ per million tokens). */
  BigDecimal cost(int prompt, int cached, int completion) {
    ModelProfile profile = properties.profile();
    int fresh = Math.max(0, prompt - cached);
    return profile
        .inputPrice()
        .multiply(BigDecimal.valueOf(fresh))
        .add(profile.cachedInputPrice().multiply(BigDecimal.valueOf(cached)))
        .add(profile.outputPrice().multiply(BigDecimal.valueOf(completion)))
        .divide(MILLION, MathContext.DECIMAL64);
  }

  private static RestClient restClient(LlmProperties properties) {
    JdkClientHttpRequestFactory requests =
        new JdkClientHttpRequestFactory(
            HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build());
    requests.setReadTimeout(properties.callTimeout());
    return RestClient.builder().requestFactory(requests).build();
  }

  private static RetryTemplate retryTemplate(LlmProperties properties) {
    RetryTemplate template =
        new RetryTemplate(
            RetryPolicy.builder()
                .maxRetries(properties.rateLimitRetries())
                .delay(properties.retryBackoff())
                .multiplier(2)
                .maxDelay(properties.retryBackoff().multipliedBy(4))
                .predicate(e -> e instanceof HttpFailure failure && failure.retryable())
                .build());
    template.setRetryListener(
        new RetryListener() {
          @Override
          public void beforeRetry(RetryPolicy policy, Retryable<?> call, RetryState state) {
            log.warn("LLM call failed, trying again: {}", state.getLastException().getMessage());
          }
        });
    return template;
  }

  /** The provider answered with an HTTP error. */
  private static final class HttpFailure extends RuntimeException {

    private static final long serialVersionUID = 1L;

    private final int status;

    HttpFailure(int status, String body) {
      super("HTTP %d from the LLM: %s".formatted(status, body));
      this.status = status;
    }

    /** 429 and 5xx: worth another attempt. */
    boolean retryable() {
      return status == 429 || status >= 500;
    }

    AnalystException toAnalystException() {
      Kind kind =
          switch (status) {
            case 401, 403 -> Kind.LLM_MISCONFIGURED;
            case 402 -> Kind.LLM_OUT_OF_CREDIT;
            default -> Kind.LLM_UNAVAILABLE;
          };
      return new AnalystException(kind, kind.userMessage(), getMessage(), this);
    }
  }
}
