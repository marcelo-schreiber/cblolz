package com.cblolz.api;

import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.apache.catalina.connector.Request;
import org.apache.catalina.connector.Response;
import org.apache.catalina.valves.ValveBase;
import org.springframework.http.HttpHeaders;

/**
 * Refuses bodies sent in chunks (411), without reading them. Tomcat reads a chunk's header inside a
 * single read, so one sent a byte at a time holds its connection past any time limit of ours, even
 * while Tomcat discards a refused body (BB-003). Browsers send a Content-Length, and Render's proxy
 * sends one even for a body it received in chunks (checked 2026-12-23).
 */
final class ChunkedBodyValve extends ValveBase {

  ChunkedBodyValve() {
    super(true);
  }

  @Override
  public void invoke(Request request, Response response) throws IOException, ServletException {
    if (request.getHeader(HttpHeaders.TRANSFER_ENCODING) == null) {
      getNext().invoke(request, response);
      return;
    }
    // One of the statuses after which Tomcat closes the connection without reading the rest.
    response.setStatus(HttpServletResponse.SC_LENGTH_REQUIRED);
    response.setContentLength(0);
  }
}
