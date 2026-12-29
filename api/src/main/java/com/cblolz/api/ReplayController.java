package com.cblolz.api;

import com.cblolz.analyst.AnalystException;
import com.cblolz.replay.ReplayFiles;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.time.Duration;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code GET /api/games/{id}/replay}: everything the site needs to replay one game, from a file
 * made with the database (no LLM, no budget and no worker), under its own per-client limit ({@code
 * api.replay-per-minute}). The site opens it from an answer whose rows name the game, or from a
 * link to it.
 */
@RestController
@ServesApi
@RequestMapping("/api")
class ReplayController {

  /** An Accept-Encoding that takes gzip (and does not refuse it with q=0). */
  private static final Pattern GZIP =
      Pattern.compile("(?i)(^|[\\s,])gzip\\s*(,|$|;\\s*q=(1|0\\.0*[1-9]))");

  private final ReplayFiles replays;

  ReplayController(ReplayFiles replays) {
    this.replays = replays;
  }

  @GetMapping(path = "/games/{id}/replay", produces = MediaType.APPLICATION_JSON_VALUE)
  ResponseEntity<byte[]> replay(
      @PathVariable String id,
      @RequestHeader(name = HttpHeaders.ACCEPT_ENCODING, defaultValue = "") String accepted)
      throws IOException {
    if (!replays.available()) {
      throw new AnalystException(
          AnalystException.Kind.DATA_UNAVAILABLE, "This database came without replays");
    }
    byte[] body = replays.gzip(id);
    if (body == null) {
      throw new GameNotFoundException();
    }
    // The data changes only with a new deploy.
    ResponseEntity.BodyBuilder response =
        ResponseEntity.ok()
            .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePublic())
            .varyBy(HttpHeaders.ACCEPT_ENCODING)
            .contentType(MediaType.APPLICATION_JSON);
    if (GZIP.matcher(accepted).find()) {
      return response.header(HttpHeaders.CONTENT_ENCODING, "gzip").body(body);
    }
    try (GZIPInputStream plain = new GZIPInputStream(new ByteArrayInputStream(body))) {
      return response.body(plain.readAllBytes());
    }
  }

  /** No game with that id. */
  static final class GameNotFoundException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    GameNotFoundException() {
      super("No such game", null, false, false);
    }
  }
}
