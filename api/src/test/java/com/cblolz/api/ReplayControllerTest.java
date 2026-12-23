package com.cblolz.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.cblolz.TestDatabase;
import com.cblolz.replay.ReplayFiles;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Clock;
import java.util.zip.GZIPInputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class ReplayControllerTest {

  private static final String REPLAY = "/api/games/LOLTMNT01_191597/replay";

  private final MockMvc mvc = mvc(TestDatabase.fixture());

  private static MockMvc mvc(Path database) {
    return MockMvcBuilders.standaloneSetup(new ReplayController(new ReplayFiles(database)))
        .setControllerAdvice(new ApiExceptionHandler(Clock.systemUTC()))
        .build();
  }

  @Test
  void sendsTheReplayOfAGameForAnHour() throws Exception {
    mvc.perform(get(REPLAY))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "max-age=3600, public"))
        .andExpect(header().string("Vary", "Accept-Encoding"))
        .andExpect(header().doesNotExist("Content-Encoding"))
        .andExpect(jsonPath("$.game.id").value("LOLTMNT01_191597"))
        .andExpect(jsonPath("$.players.length()").value(10));
  }

  @ParameterizedTest
  @ValueSource(strings = {"gzip", "gzip, deflate, br, zstd", "br;q=1.0, gzip;q=0.8"})
  void sendsItCompressedToWhoTakesGzip(String accepted) throws Exception {
    byte[] body =
        mvc.perform(get(REPLAY).header("Accept-Encoding", accepted))
            .andExpect(status().isOk())
            .andExpect(header().string("Content-Encoding", "gzip"))
            .andReturn()
            .getResponse()
            .getContentAsByteArray();

    assertThat(new GZIPInputStream(new ByteArrayInputStream(body)).readAllBytes())
        .asString(StandardCharsets.UTF_8)
        .startsWith("{\"game\":{\"id\":\"LOLTMNT01_191597\"");
  }

  @ParameterizedTest
  @ValueSource(strings = {"identity", "br", "gzip;q=0", "gzip;q=0.0, br", "x-gzipped"})
  void neverSendsGzipToWhoDoesNot(String accepted) throws Exception {
    mvc.perform(get(REPLAY).header("Accept-Encoding", accepted))
        .andExpect(status().isOk())
        .andExpect(header().doesNotExist("Content-Encoding"))
        .andExpect(jsonPath("$.players.length()").value(10));
  }

  @Test
  void anUnknownOrMalformedGameIsNotFound() throws Exception {
    mvc.perform(get("/api/games/LOLTMNT01_1/replay"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.error").value("NOT_FOUND"));
    mvc.perform(get("/api/games/a'b/replay")).andExpect(status().isNotFound());
  }

  @Test
  void aDatabaseWithoutReplaysIsUnavailable(@TempDir Path dir) throws Exception {
    mvc(dir.resolve("cblolz.duckdb"))
        .perform(get(REPLAY))
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.error").value("UNAVAILABLE"));
  }
}
