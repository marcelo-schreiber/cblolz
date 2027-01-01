package com.cblolz.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.SocketTimeoutException;
import java.time.Duration;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import org.jspecify.annotations.NonNull;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Receives the whole body of a request before anything else runs, within limits: its size, the time
 * it takes and how many each client sends at once. Tomcat's timeout is per read, so a body sent a
 * byte at a time would hold one of its few connections for as long as the sender liked (BB-003).
 */
final class RequestBodyFilter extends OncePerRequestFilter {

  /**
   * For the whole body; a question fits in the packet of its headers. Checked after each read, so a
   * sender that goes silent is cut by server.tomcat.connection-timeout instead.
   */
  static final Duration TIME = Duration.ofSeconds(5);

  /** Bodies one client may be sending at the same time. */
  static final int PER_CLIENT = 5;

  /** What had already arrived of a refused body, read so that closing does not lose the answer. */
  private static final int MAX_DISCARDED = 64 * 1024;

  private final int maxBytes;
  private final ApiProperties.ClientIpSource clientIp;
  private final ObjectMapper json;
  private final Duration time;
  private final Map<String, Integer> receiving = new HashMap<>();

  RequestBodyFilter(ApiProperties properties, ObjectMapper json) {
    this(properties, json, TIME);
  }

  RequestBodyFilter(ApiProperties properties, ObjectMapper json, Duration time) {
    this.maxBytes = properties.maxBodyBytes();
    this.clientIp = properties.clientIp();
    this.json = json;
    this.time = time;
  }

  @Override
  protected void doFilterInternal(
      @NonNull HttpServletRequest request,
      @NonNull HttpServletResponse response,
      @NonNull FilterChain chain)
      throws ServletException, IOException {
    // No length, no body: ChunkedBodyValve refused the other kind.
    long length = request.getContentLengthLong();
    if (length <= 0) {
      chain.doFilter(request, response);
      return;
    }
    if (length > maxBytes) {
      refuse(
          request,
          response,
          "/mcp".equals(request.getRequestURI())
              ? ApiErrorController.mcp(HttpStatus.CONTENT_TOO_LARGE)
              : ApiExceptionHandler.tooLarge());
      return;
    }
    String client = ClientIp.of(request, clientIp);
    if (!start(client)) {
      refuse(request, response, ApiExceptionHandler.probeLimited(time));
      return;
    }
    byte[] body;
    try {
      body = receive(request.getInputStream(), (int) length);
    } finally {
      finish(client);
    }
    if (body == null) {
      refuse(request, response, ApiExceptionHandler.tooSlow());
    } else {
      chain.doFilter(new Received(request, body), response);
    }
  }

  private synchronized boolean start(String client) {
    int count = receiving.getOrDefault(client, 0);
    if (count >= PER_CLIENT) {
      return false;
    }
    receiving.put(client, count + 1);
    return true;
  }

  private synchronized void finish(String client) {
    receiving.computeIfPresent(client, (key, count) -> count == 1 ? null : count - 1);
  }

  /** The body, or null if it did not arrive in time. */
  private byte[] receive(InputStream in, int length) throws IOException {
    long start = System.nanoTime();
    byte[] body = new byte[length];
    int size = 0;
    while (size < body.length) {
      int n;
      try {
        n = in.read(body, size, body.length - size);
      } catch (SocketTimeoutException e) {
        // Nothing came for server.tomcat.connection-timeout.
        return null;
      }
      if (n < 0) {
        break;
      }
      size += n;
      if (System.nanoTime() - start > time.toNanos()) {
        return null;
      }
    }
    return Arrays.copyOf(body, size);
  }

  /** Answers and closes the connection: the rest of the body is not waited for. */
  private void refuse(
      HttpServletRequest request, HttpServletResponse response, ResponseEntity<ApiError> refusal)
      throws IOException {
    InputStream in = request.getInputStream();
    byte[] discarded = new byte[4096];
    for (int read = 0; read < MAX_DISCARDED && in.available() > 0; ) {
      read += Math.max(1, in.read(discarded));
    }
    response.setStatus(refusal.getStatusCode().value());
    refusal
        .getHeaders()
        .forEach((name, values) -> values.forEach(v -> response.addHeader(name, v)));
    response.setHeader(HttpHeaders.CONNECTION, "close");
    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
    response.setCharacterEncoding("UTF-8");
    json.writeValue(response.getOutputStream(), refusal.getBody());
  }

  /** A request whose body is already here. */
  private static final class Received extends HttpServletRequestWrapper {

    private final ByteArrayInputStream body;

    Received(HttpServletRequest request, byte[] body) {
      super(request);
      this.body = new ByteArrayInputStream(body);
    }

    @Override
    public ServletInputStream getInputStream() {
      return new ServletInputStream() {
        @Override
        public int read() {
          return body.read();
        }

        @Override
        public int read(byte[] buffer, int offset, int length) {
          return body.read(buffer, offset, length);
        }

        @Override
        public boolean isFinished() {
          return body.available() == 0;
        }

        @Override
        public boolean isReady() {
          return true;
        }

        @Override
        public void setReadListener(ReadListener listener) {
          throw new UnsupportedOperationException();
        }
      };
    }
  }
}
