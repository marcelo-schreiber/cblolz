package com.cblolz.replay;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.TestDatabase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.GZIPInputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** The replays the transform writes next to the fixture database (one real game). */
class ReplayFilesTest {

  private static final String GAME = "LOLTMNT01_191597";
  private static final ObjectMapper JSON = new ObjectMapper();

  @Test
  void theTransformWritesTheWholeGame() throws IOException {
    byte[] file = new ReplayFiles(TestDatabase.fixture()).gzip(GAME);
    JsonNode replay = JSON.readTree(new GZIPInputStream(new ByteArrayInputStream(file)));

    assertThat(replay.get("game").get("id").asText()).isEqualTo(GAME);
    assertThat(replay.get("game").get("start_time_utc").asText())
        .matches("\\d{4}-\\d\\d-\\d\\dT.*");
    // The links come from media.game_vods, which generated SQL cannot read; none in the fixture.
    assertThat(replay.get("game").has("vod_game_start")).isTrue();
    assertThat(replay.get("game").get("ddragon_version").asText()).matches("\\d+\\.\\d+\\.1");
    assertThat(replay.get("players")).hasSize(10);
    assertThat(replay.get("players").get(0).has("game_id")).isFalse();
    assertThat(replay.get("players").get(0).get("side").asText()).isEqualTo("blue");
    assertThat(replay.get("players").get(0).get("role").asText()).isEqualTo("top");
    assertThat(replay.get("players").get(0).get("items").isArray()).isTrue();
    assertThat(replay.get("draft")).hasSize(20);
    assertThat(replay.get("draft").get(0).get("action").asText()).isEqualTo("ban");
    assertThat(replay.get("draft").get(6).get("nickname").isTextual()).isTrue();
    assertThat(replay.get("events").size()).isPositive();
    assertThat(replay.get("events").get(0).has("killer")).isTrue();
    assertThat(replay.get("team_frames").size()).isEven().isPositive();
    assertThat(replay.get("player_frames").size()).isEqualTo(replay.get("team_frames").size() * 5);
    assertThat(replay.get("item_purchases").get(0).get("item").isTextual()).isTrue();
  }

  @Test
  void answersNothingForUnknownOrMalformedIds() {
    ReplayFiles replays = new ReplayFiles(TestDatabase.fixture());

    assertThat(replays.gzip("LOLTMNT01_1")).isNull();
    assertThat(replays.gzip("../cblolz.duckdb")).isNull();
    assertThat(replays.gzip(null)).isNull();
  }

  @Test
  void theSameDatabaseGivesTheSameFilesAndOldOnesGo(@TempDir Path dir) throws Exception {
    Path replays = Files.createDirectory(dir.resolve("replays"));
    Files.writeString(replays.resolve("OLD.json.gz"), "x");

    assertThat(ReplayExport.write(TestDatabase.fixture(), replays, JSON)).isOne();

    try (var files = Files.list(replays)) {
      assertThat(files).containsExactly(replays.resolve(GAME + ".json.gz"));
    }
    assertThat(replays.resolve(GAME + ".json.gz"))
        .hasBinaryContent(new ReplayFiles(TestDatabase.fixture()).gzip(GAME));
  }

  @Test
  void aDatabaseWithoutReplaysSaysSo(@TempDir Path dir) {
    assertThat(new ReplayFiles(dir.resolve("cblolz.duckdb")).available()).isFalse();
    assertThat(new ReplayFiles(TestDatabase.fixture()).available()).isTrue();
  }
}
