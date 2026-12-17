package com.cblolz.api;

import com.cblolz.analyst.AnalystException;
import com.cblolz.query.QueryFailedException;
import com.cblolz.query.QueryRejectedException;
import com.cblolz.replay.ReplayService;
import java.time.Duration;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code GET /api/games/{id}/replay}: everything the site needs to replay one game, from fixed
 * queries (no LLM and no budget), under its own per-client limit ({@code api.replay-per-minute}).
 * The site opens it only from an answer whose rows name the game.
 */
@RestController
@ServesApi
@RequestMapping("/api")
class ReplayController {

  private final ReplayService replays;

  ReplayController(ReplayService replays) {
    this.replays = replays;
  }

  @GetMapping(path = "/games/{id}/replay", produces = MediaType.APPLICATION_JSON_VALUE)
  ResponseEntity<byte[]> replay(@PathVariable String id) {
    byte[] body;
    try {
      body = replays.replay(id);
    } catch (QueryFailedException e) {
      throw new AnalystException(
          e.kind() == QueryFailedException.Kind.BUSY
              ? AnalystException.Kind.BUSY
              : AnalystException.Kind.DATA_UNAVAILABLE,
          "Replay of a game: " + e.getMessage());
    } catch (QueryRejectedException e) {
      throw new IllegalStateException("A fixed query was rejected", e);
    }
    if (body == null) {
      throw new GameNotFoundException();
    }
    // The data changes only with a new deploy.
    return ResponseEntity.ok()
        .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePublic())
        .contentType(MediaType.APPLICATION_JSON)
        .body(body);
  }

  /** No game with that id. */
  static final class GameNotFoundException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    GameNotFoundException() {
      super("No such game", null, false, false);
    }
  }
}
