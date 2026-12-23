package com.cblolz.analyst;

import com.cblolz.analyst.AnalystException.Kind;
import com.cblolz.analyst.LlmProperties.ModelProfile;
import com.cblolz.analyst.LlmProperties.StructuredOutput;
import com.cblolz.analyst.LlmProperties.Thinking;
import com.openai.client.OpenAIClient;
import com.openai.client.OpenAIClientImpl;
import com.openai.core.ClientOptions;
import com.openai.core.Timeout;
import com.openai.errors.OpenAIServiceException;
import com.openai.models.completions.CompletionUsage;
import java.math.BigDecimal;
import java.math.MathContext;
import java.net.ConnectException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatModel.ResponseFormat;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.openai.http.okhttp.SpringAiOpenAiHttpClient;
import org.springframework.core.retry.RetryListener;
import org.springframework.core.retry.RetryPolicy;
import org.springframework.core.retry.RetryState;
import org.springframework.core.retry.RetryTemplate;
import org.springframework.core.retry.Retryable;

/**
 * {@link LlmClient} over Spring AI's OpenAI client, pointed at any OpenAI-compatible provider. Per
 * model profile: JSON Schema or JSON mode for the SQL; enable_thinking always sent (Gemma turns
 * reasoning off on its own with a response_format when it is missing), plus thinking_budget or
 * reasoning_effort when reasoning is on. Retries only HTTP 429 and 5xx, a few times and briefly;
 * 401 and 402 stop at once. The OpenAI SDK's own retries are off: they repeat time-outs too, and
 * each repeated call may be billed without {@link DailyBudget} knowing.
 */
public final class SpringAiLlmClient implements LlmClient {

  private static final Logger log = LoggerFactory.getLogger(SpringAiLlmClient.class);

  /** What the SQL call must return. */
  static final String SQL_SCHEMA =
      """
      {
        "type": "object",
        "properties": {
          "sql": {"type": ["string", "null"]},
          "assumptions": {"type": "array", "items": {"type": "string"}},
          "cannot_answer": {"type": ["string", "null"]}
        },
        "required": ["sql", "assumptions", "cannot_answer"],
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

  private static final BigDecimal MILLION = BigDecimal.valueOf(1_000_000);

  private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);

  private final LlmProperties properties;
  private final RetryTemplate retry;
  private volatile OpenAiChatModel chatModel;

  public SpringAiLlmClient(LlmProperties properties) {
    this.properties = properties;
    this.retry = retryTemplate(properties);
  }

  @Override
  public LlmReply complete(List<Message> messages, Mode mode) {
    if (!properties.configured()) {
      throw new AnalystException(
          Kind.LLM_MISCONFIGURED, "No API key: set LLM_API_KEY or EMPIRIOLABS_API_KEY");
    }
    long start = System.nanoTime();
    ChatResponse response;
    try {
      Prompt prompt = new Prompt(springMessages(messages), options(mode));
      response = retry.invoke(() -> chatModel().call(prompt));
    } catch (OpenAIServiceException e) {
      throw httpFailure(e);
    } catch (RuntimeException e) {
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

  /** An HTTP error from the provider (its message is the provider's: never the request or key). */
  private static AnalystException httpFailure(OpenAIServiceException e) {
    Kind kind =
        switch (e.statusCode()) {
          case 401, 403 -> Kind.LLM_MISCONFIGURED;
          case 402 -> Kind.LLM_OUT_OF_CREDIT;
          default -> Kind.LLM_UNAVAILABLE;
        };
    return new AnalystException(kind, kind.userMessage(), describe(e), e);
  }

  private static String describe(OpenAIServiceException e) {
    String message = String.valueOf(e.getMessage()).replaceAll("\\s+", " ").strip();
    return "HTTP %d from the LLM: %s"
        .formatted(e.statusCode(), message.substring(0, Math.min(message.length(), 300)));
  }

  /** HTTP 429 and 5xx: worth another attempt. */
  private static boolean retryable(Throwable e) {
    return e instanceof OpenAIServiceException http
        && (http.statusCode() == 429 || http.statusCode() >= 500);
  }

  /** Refused, unknown host or no answer to the connection itself: no request was sent. */
  private static boolean neverConnected(Throwable e) {
    for (Throwable cause = e; cause != null; cause = cause.getCause()) {
      if (cause instanceof ConnectException
          || cause instanceof UnknownHostException
          // The JDK's words; a time-out while reading is the same class ("Read timed out").
          || (cause instanceof SocketTimeoutException
              && "Connect timed out".equalsIgnoreCase(cause.getMessage()))) {
        return true;
      }
    }
    return false;
  }

  private BigDecimal worstCaseCostUsd(List<Message> messages, Mode mode) {
    return properties.worstCaseCostUsd(properties.model(), PromptTokens.atMost(messages), mode);
  }

  /** Request options for this call: model, limits, output format and reasoning. */
  OpenAiChatOptions options(Mode mode) {
    ModelProfile profile = properties.profile();
    boolean thinking = mode == Mode.SQL && properties.thinking() == Thinking.ON;
    int maxTokens = properties.maxOutputTokens(mode);
    OpenAiChatOptions.Builder options =
        OpenAiChatOptions.builder()
            .model(properties.model())
            .maxTokens(maxTokens)
            .temperature(properties.temperature());
    if (properties.seed() != null) {
      options.seed(properties.seed());
    }
    Map<String, Object> extra = new LinkedHashMap<>();
    extra.put("enable_thinking", thinking);
    if (thinking) {
      switch (profile.thinkingLimit()) {
        case BUDGET -> extra.put("thinking_budget", properties.thinkingBudget());
        case EFFORT -> options.reasoningEffort(properties.reasoningEffort());
        case NONE -> {
          // Nothing to set: the model reasons as long as it wants.
        }
      }
    }
    options.extraBody(extra);
    // Both calls return JSON: the SQL plan, or the answer as a text or a list.
    options.responseFormat(
        profile.structuredOutput() == StructuredOutput.JSON_SCHEMA
            ? ResponseFormat.builder()
                .type(ResponseFormat.Type.JSON_SCHEMA)
                .jsonSchema(mode == Mode.SQL ? SQL_SCHEMA : ANSWER_SCHEMA)
                .strict(true)
                .build()
            : ResponseFormat.builder().type(ResponseFormat.Type.JSON_OBJECT).build());
    return options.build();
  }

  /**
   * @param unknownCostUsd what the call counts as when the provider does not say its tokens
   */
  private LlmReply reply(ChatResponse response, long millis, BigDecimal unknownCostUsd) {
    String content =
        response.getResult() == null || response.getResult().getOutput().getText() == null
            ? ""
            : response.getResult().getOutput().getText();
    var usage = response.getMetadata().getUsage();
    int prompt = orZero(usage.getPromptTokens());
    int completion = orZero(usage.getCompletionTokens());
    int cached = 0;
    int reasoning = 0;
    if (usage.getNativeUsage() instanceof CompletionUsage details) {
      cached =
          details
              .promptTokensDetails()
              .flatMap(CompletionUsage.PromptTokensDetails::cachedTokens)
              .map(Math::toIntExact)
              .orElse(0);
      reasoning =
          details
              .completionTokensDetails()
              .flatMap(CompletionUsage.CompletionTokensDetails::reasoningTokens)
              .map(Math::toIntExact)
              .orElse(0);
    }
    return new LlmReply(
        content,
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

  private static int orZero(Integer value) {
    return value == null ? 0 : value;
  }

  private static List<org.springframework.ai.chat.messages.Message> springMessages(
      List<Message> messages) {
    return messages.stream()
        .<org.springframework.ai.chat.messages.Message>map(m ->
            switch (m.role()) {
              case SYSTEM -> new SystemMessage(m.text());
              case USER -> new UserMessage(m.text());
              case ASSISTANT -> new AssistantMessage(m.text());
            })
        .toList();
  }

  private OpenAiChatModel chatModel() {
    OpenAiChatModel model = chatModel;
    if (model == null) {
      synchronized (this) {
        model = chatModel;
        if (model == null) {
          model = build();
          chatModel = model;
        }
      }
    }
    return model;
  }

  private OpenAiChatModel build() {
    Timeout timeout =
        Timeout.builder().connect(CONNECT_TIMEOUT).request(properties.callTimeout()).build();
    OpenAIClient client =
        new OpenAIClientImpl(
            ClientOptions.builder()
                .httpClient(SpringAiOpenAiHttpClient.builder().timeout(timeout).build())
                .baseUrl(properties.baseUrl() + "/v1")
                .apiKey(properties.apiKey())
                .timeout(timeout)
                .maxRetries(0)
                .build());
    return OpenAiChatModel.builder()
        .openAiClient(client)
        .openAiClientAsync(client.async())
        .options(OpenAiChatOptions.builder().model(properties.model()).build())
        .build();
  }

  private static RetryTemplate retryTemplate(LlmProperties properties) {
    RetryTemplate template =
        new RetryTemplate(
            RetryPolicy.builder()
                .maxRetries(properties.rateLimitRetries())
                .delay(properties.retryBackoff())
                .multiplier(2)
                .maxDelay(properties.retryBackoff().multipliedBy(4))
                .predicate(SpringAiLlmClient::retryable)
                .build());
    template.setRetryListener(
        new RetryListener() {
          @Override
          public void beforeRetry(RetryPolicy policy, Retryable<?> call, RetryState state) {
            if (state.getLastException() instanceof OpenAIServiceException e) {
              log.warn("LLM call failed, trying again: {}", describe(e));
            }
          }
        });
    return template;
  }
}
