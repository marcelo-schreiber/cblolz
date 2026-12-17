package com.cblolz.replay;

import static org.assertj.core.api.Assertions.assertThat;

import com.cblolz.TestDatabase;
import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryEngine;
import com.cblolz.query.QueryProperties;
import com.cblolz.query.ReadOnlyDatabase;
import com.cblolz.query.SqlValidator;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.util.unit.DataSize;

/** The replay's fixed queries against the fixture database (one real game). */
public class ReplayServiceTest {

  private static final String GAME = "LOLTMNT01_191597";
  private static final ObjectMapper JSON = new ObjectMapper();

  private static ReadOnlyDatabase database;
  private static QueryEngine engine;

  @BeforeAll
  static void open() throws Exception {
    QueryProperties limits = limits(TestDatabase.fixture());
    database = new ReadOnlyDatabase(limits);
    engine = new QueryEngine(database, new SqlValidator(10_000, 64), limits);
  }

  @AfterAll
  static void close() throws Exception {
    database.close();
  }

  public static QueryProperties limits(Path db) {
    return new QueryProperties(
        db,
        50,
        200,
        20,
        262_144,
        Duration.ofSeconds(10),
        "256MB",
        1,
        10_000,
        64,
        2,
        Duration.ofSeconds(1),
        new QueryProperties.Worker(
            DataSize.ofMegabytes(320),
            DataSize.ofMegabytes(64),
            Duration.ofSeconds(30),
            Duration.ofSeconds(2),
            false));
  }

  @Test
  void buildsTheWholeGameFromFixedQueries() throws IOException {
    JsonNode replay = JSON.readTree(new ReplayService(engine, JSON, 2).replay(GAME));

    assertThat(replay.get("game").get("id").asText()).isEqualTo(GAME);
    // The links come from media.game_vods, which generated SQL cannot read; none in the fixture.
    assertThat(replay.get("game").has("vod_game_start")).isTrue();
    assertThat(replay.get("game").get("ddragon_version").asText()).matches("\\d+\\.\\d+\\.1");
    assertThat(replay.get("players")).hasSize(10);
    assertThat(replay.get("players").get(0).get("side").asText()).isEqualTo("blue");
    assertThat(replay.get("players").get(0).get("role").asText()).isEqualTo("top");
    assertThat(replay.get("players").get(0).get("items").isArray()).isTrue();
    assertThat(replay.get("events").size()).isPositive();
    assertThat(replay.get("events").get(0).has("killer")).isTrue();
    assertThat(replay.get("team_frames").size()).isEven().isPositive();
    assertThat(replay.get("player_frames").size()).isEqualTo(replay.get("team_frames").size() * 5);
    assertThat(replay.get("item_purchases").get(0).get("item").isTextual()).isTrue();
  }

  @Test
  void answersNothingForUnknownOrMalformedIdsAndKeepsWhatItBuilt() {
    ReplayService replays = new ReplayService(engine, JSON, 2);

    assertThat(replays.replay("LOLTMNT01_1")).isNull();
    assertThat(replays.replay("../../etc")).isNull();
    assertThat(replays.replay(null)).isNull();
    assertThat(replays.replay(GAME)).isSameAs(replays.replay(GAME));
  }

  @Test
  void theCatalogNamesEveryGame() {
    GameCatalog catalog = new GameCatalog(engine);

    assertThat(catalog.find(GAME).label())
        .isEqualTo("LOUD x paiN Gaming · LTA South 2025 Split 1, rodada 1 · jogo 1");
    assertThat(engine.runFixed(FixedQuery.GAME_LABELS, "all").truncated()).isFalse();
  }
}
