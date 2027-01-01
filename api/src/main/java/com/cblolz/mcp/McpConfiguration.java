package com.cblolz.mcp;

import com.cblolz.AnswersQuestions;
import com.cblolz.api.ApiMetrics;
import com.cblolz.api.ApiProperties;
import com.cblolz.api.ClientIp;
import com.cblolz.query.QueryProperties;
import com.cblolz.query.SqlExecutor;
import com.cblolz.replay.GameCatalog;
import com.fasterxml.jackson.annotation.JsonIncludeProperties;
import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.databind.JsonSerializer;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializerProvider;
import com.fasterxml.jackson.databind.module.SimpleModule;
import io.github.bucket4j.TimeMeter;
import io.modelcontextprotocol.common.McpTransportContext;
import io.modelcontextprotocol.json.jackson2.JacksonMcpJsonMapper;
import io.modelcontextprotocol.server.McpServer;
import io.modelcontextprotocol.server.transport.DefaultServerTransportSecurityValidator;
import io.modelcontextprotocol.server.transport.HttpServletStatelessServerTransport;
import io.modelcontextprotocol.spec.McpError;
import io.modelcontextprotocol.spec.McpSchema.ErrorCodes;
import io.modelcontextprotocol.spec.McpSchema.JSONRPCResponse.JSONRPCError;
import io.modelcontextprotocol.spec.McpSchema.ServerCapabilities;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.boot.web.servlet.ServletRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.io.ClassPathResource;

/**
 * The MCP server at {@code /mcp}: the visitor's own assistant (Claude, ChatGPT) writes the SQL and
 * the answer, and this app only runs the query. The official SDK, stateless: plain JSON answers, no
 * session and no open connection. The body limits of every path ({@code com.cblolz.api}) apply here
 * too.
 */
@Configuration(proxyBeanMethods = false)
@AnswersQuestions
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@ConditionalOnBooleanProperty("mcp.enabled")
@EnableConfigurationProperties(McpProperties.class)
class McpConfiguration {

  static final String PATH = "/mcp";

  private static final String INSTRUCTIONS =
      "Match data of CBLOL, the Brazilian League of Legends championship, since 2018. Call"
          + " get_schema once, then run_query with your own SQL.";

  static final String INTERNAL = "Invalid request or internal error";

  /** The SDK answers a bad request with its exception as JSON, stack trace included. */
  @JsonIncludeProperties("jsonRpcError")
  private interface OnlyTheError {}

  /**
   * Every error the SDK sends goes through here. An internal one has the message of whatever
   * exception it was, so the client gets a fixed text instead.
   */
  private static final class SafeError extends JsonSerializer<JSONRPCError> {

    @Override
    public void serialize(JSONRPCError error, JsonGenerator out, SerializerProvider provider)
        throws IOException {
      boolean internal = error.code() == ErrorCodes.INTERNAL_ERROR;
      out.writeStartObject();
      out.writeNumberField("code", error.code());
      out.writeStringField("message", internal ? INTERNAL : error.message());
      if (!internal && error.data() != null) {
        out.writeObjectField("data", error.data());
      }
      out.writeEndObject();
    }
  }

  @Bean
  McpTools mcpTools(
      SqlExecutor executor,
      GameCatalog games,
      ObjectMapper json,
      McpProperties properties,
      ApiProperties api,
      QueryProperties query,
      ApiMetrics metrics)
      throws IOException {
    String guide = new ClassPathResource("mcp/guide.md").getContentAsString(StandardCharsets.UTF_8);
    return new McpTools(
        executor,
        games,
        json,
        guide,
        properties,
        new McpLimits(properties, api, query.timeout().plus(query.worker().killGrace())),
        new McpUsage(metrics, Clock.systemUTC()));
  }

  /** After the limit per client, which refuses without counting. */
  @Bean
  FilterRegistrationBean<McpBytesFilter> mcpBytesFilter(McpProperties properties) {
    FilterRegistrationBean<McpBytesFilter> registration =
        new FilterRegistrationBean<>(new McpBytesFilter(properties, TimeMeter.SYSTEM_NANOTIME));
    registration.addUrlPatterns(PATH);
    registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 2);
    return registration;
  }

  @Bean
  ServletRegistrationBean<HttpServletStatelessServerTransport> mcpServlet(
      McpTools tools, ObjectMapper json, ApiProperties api) {
    ObjectMapper safe =
        json.copy()
            .addMixIn(McpError.class, OnlyTheError.class)
            .registerModule(new SimpleModule().addSerializer(JSONRPCError.class, new SafeError()));
    HttpServletStatelessServerTransport transport =
        HttpServletStatelessServerTransport.builder()
            .messageEndpoint(PATH)
            .contextExtractor(request ->
                McpTransportContext.create(
                    Map.of(McpTools.CLIENT_IP, ClientIp.of(request, api.clientIp()))))
            .jsonMapper(new JacksonMcpJsonMapper(safe))
            // No origin is allowed: assistants call from their servers, without one, and a page of
            // another site must not query through its visitor's browser.
            .httpHeaderValidator(DefaultServerTransportSecurityValidator.builder().build())
            .build();
    McpServer.sync(transport)
        .serverInfo("cblolz", "1")
        .instructions(INSTRUCTIONS)
        // On the request's own thread, not on Reactor's pool.
        .immediateExecution(true)
        .capabilities(ServerCapabilities.builder().tools(false).build())
        .tools(tools.all())
        .build();
    return new ServletRegistrationBean<>(transport, PATH);
  }
}
