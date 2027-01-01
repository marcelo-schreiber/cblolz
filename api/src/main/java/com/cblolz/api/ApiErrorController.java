package com.cblolz.api;

import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.webmvc.error.ErrorController;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code /error}, where the servlet container forwards errors that never reached a controller
 * (filters, {@code sendError}). Answers in the API's own format, {@link ApiError}, instead of
 * Spring Boot's (which also shows the framework). Called directly, with no error to report, it is a
 * 404 like any unknown address.
 */
@RestController
@ServesApi
class ApiErrorController implements ErrorController {

  private static final String MCP_ONLY =
      "This is the MCP server of cblolz. Add this address as a connector in your assistant"
          + " (Claude, ChatGPT).";

  @RequestMapping("/error")
  ResponseEntity<ApiError> error(HttpServletRequest request) {
    HttpStatus status =
        request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE) instanceof Integer code
            ? HttpStatus.resolve(code)
            : null;
    if (status == null || status == HttpStatus.NOT_FOUND) {
      return body(HttpStatus.NOT_FOUND, "NOT_FOUND", "Endereço inexistente. Use POST /api/ask.");
    }
    if ("/mcp".equals(request.getAttribute(RequestDispatcher.ERROR_REQUEST_URI))) {
      return mcp(status);
    }
    return switch (status) {
      case METHOD_NOT_ALLOWED -> body(status, "METHOD_NOT_ALLOWED", "Use POST /api/ask.");
      case CONTENT_TOO_LARGE -> ApiExceptionHandler.tooLarge();
      case UNSUPPORTED_MEDIA_TYPE ->
          body(status, "INVALID_REQUEST", "Envie o corpo como application/json.");
      default ->
          status.is4xxClientError()
              ? body(
                  HttpStatus.BAD_REQUEST,
                  "INVALID_REQUEST",
                  "Envie um JSON no formato {\"question\": \"...\"}.")
              : body(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL", ApiExceptionHandler.INTERNAL);
    };
  }

  /** In English: the reader is somebody's assistant, or who opened the address in a browser. */
  static ResponseEntity<ApiError> mcp(HttpStatus status) {
    return switch (status) {
      case METHOD_NOT_ALLOWED -> body(status, "METHOD_NOT_ALLOWED", MCP_ONLY);
      case FORBIDDEN -> body(status, "ORIGIN_NOT_ALLOWED", "Web pages cannot call this server.");
      case CONTENT_TOO_LARGE ->
          body(status, "PAYLOAD_TOO_LARGE", "The request is too large. Send a shorter query.");
      case UNSUPPORTED_MEDIA_TYPE ->
          body(status, "INVALID_REQUEST", "Send the body as application/json.");
      default ->
          status.is4xxClientError()
              ? body(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "Send a JSON-RPC message.")
              : body(
                  HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL", "Internal error. Try again later.");
    };
  }

  private static ResponseEntity<ApiError> body(HttpStatus status, String code, String message) {
    // JSON whatever the Accept says: an MCP client's GET asks only for text/event-stream, and the
    // error would fail with "No acceptable representation".
    return ResponseEntity.status(status)
        .contentType(MediaType.APPLICATION_JSON)
        .body(new ApiError(code, message));
  }
}
