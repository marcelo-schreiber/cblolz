package com.cblolz.transform;

import static com.cblolz.transform.TransformerTest.FIXTURE;
import static com.cblolz.transform.TransformerTest.copyFixture;
import static com.cblolz.transform.TransformerTest.query;
import static com.cblolz.transform.TransformerTest.transform;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.cblolz.TestDatabase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.function.Consumer;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * picks_bans, game_events, player_frames and item_purchases from the fixture game (LOUD blue x paiN
 * red). Expected values were read from the raw JSON, not from this code.
 */
class TimelineAndDraftTest {

  private static final String GAME = "LOLTMNT01_191597";

  @TempDir Path dir;

  @Test
  void draftFollowsTheProfessionalOrder() throws Exception {
    Path db = dir.resolve("cblolz.duckdb");
    transform(FIXTURE, db);

    assertThat(
            query(
                db,
                "SELECT draft_order, action, draft_phase, side, champion, role FROM picks_bans"
                    + " ORDER BY draft_order"))
        .containsExactly(
            List.of("1", "ban", "1", "blue", "Yone", "null"),
            List.of("2", "ban", "1", "red", "Skarner", "null"),
            List.of("3", "ban", "1", "blue", "Maokai", "null"),
            List.of("4", "ban", "1", "red", "Kalista", "null"),
            List.of("5", "ban", "1", "blue", "Ambessa", "null"),
            List.of("6", "ban", "1", "red", "Varus", "null"),
            List.of("7", "pick", "1", "blue", "K'Sante", "top"),
            List.of("8", "pick", "1", "red", "Orianna", "mid"),
            List.of("9", "pick", "1", "red", "Nocturne", "jungle"),
            List.of("10", "pick", "1", "blue", "Ezreal", "adc"),
            List.of("11", "pick", "1", "blue", "Azir", "mid"),
            List.of("12", "pick", "1", "red", "Gnar", "top"),
            List.of("13", "ban", "2", "red", "Xin Zhao", "null"),
            List.of("14", "ban", "2", "blue", "Rakan", "null"),
            List.of("15", "ban", "2", "red", "Leona", "null"),
            List.of("16", "ban", "2", "blue", "Kai'Sa", "null"),
            List.of("17", "pick", "2", "red", "Corki", "adc"),
            List.of("18", "pick", "2", "blue", "Sejuani", "jungle"),
            List.of("19", "pick", "2", "blue", "Rell", "support"),
            List.of("20", "pick", "2", "red", "Alistar", "support"));
    assertThat(
            query(
                db,
                "SELECT count(*) FROM picks_bans d JOIN player_game_stats s"
                    + " ON s.game_id = d.game_id AND s.player_id = d.player_id"
                    + " AND s.champion_id = d.champion_id AND s.role = d.role"
                    + " AND s.team_id = d.team_id"))
        .containsExactly(List.of("10"));
  }

  @Test
  void aMissedBanHasNoChampion() throws Exception {
    Path raw = copyFixture(dir);
    replace(
        raw.resolve("cargo/picks_and_bans.json"),
        "\"Team2Ban5\": \"Leona\"",
        "\"Team2Ban5\": \"None\"");
    Path db = dir.resolve("cblolz.duckdb");
    transform(raw, db);

    assertThat(
            query(
                db, "SELECT action, champion_id, champion FROM picks_bans WHERE draft_order = 15"))
        .containsExactly(List.of("ban", "null", "null"));
  }

  @Test
  void refusesADraftThatWasNotPlayed() throws Exception {
    Path raw = copyFixture(dir);
    replace(
        raw.resolve("cargo/picks_and_bans.json"),
        "\"Team1Pick1\": \"K'Sante\"",
        "\"Team1Pick1\": \"Aatrox\"");

    assertThatThrownBy(() -> transform(raw, dir.resolve("cblolz.duckdb")))
        .hasMessageContaining(GAME)
        .hasMessageContaining("Aatrox");
  }

  @Test
  void eventsSayWhoKilledWhomWhenAndWithWhom() throws Exception {
    Path db = dir.resolve("cblolz.duckdb");
    transform(FIXTURE, db);

    assertThat(
            query(
                db,
                "SELECT e.game_time_seconds, k.champion, v.champion, e.team_id = k.team_id"
                    + " FROM game_events e"
                    + " JOIN player_game_stats k ON k.game_id = e.game_id AND k.player_id = e.player_id"
                    + " JOIN player_game_stats v"
                    + " ON v.game_id = e.game_id AND v.player_id = e.victim_player_id"
                    + " WHERE e.first_blood"))
        .containsExactly(List.of("278", "Corki", "Sejuani", "true"));
    // The way the schema COMMENT teaches to read the assist list.
    assertThat(
            query(
                db,
                "SELECT s.champion FROM game_events e JOIN player_game_stats s"
                    + " ON s.game_id = e.game_id AND list_contains(e.assisting_player_ids, s.player_id)"
                    + " WHERE e.first_blood"))
        .containsExactlyInAnyOrder(List.of("Nocturne"), List.of("Alistar"));
  }

  @Test
  void eventsCreditObjectivesAndStructuresToTheTeamThatTookThem() throws Exception {
    Path db = dir.resolve("cblolz.duckdb");
    transform(FIXTURE, db);

    assertThat(
            query(
                db,
                "SELECT t.name, e.subtype, count(*) FROM game_events e JOIN teams t ON t.id = e.team_id"
                    + " WHERE e.event_type = 'dragon' GROUP BY ALL ORDER BY ALL"))
        .containsExactly(
            List.of("LOUD", "Infernal", "3"),
            List.of("paiN Gaming", "Cloud", "1"),
            List.of("paiN Gaming", "Infernal", "1"),
            List.of("paiN Gaming", "Mountain", "1"));
    assertThat(
            query(
                db,
                "SELECT t.name, e.event_type, count(*), count(DISTINCT e.lane) FROM game_events e"
                    + " JOIN teams t ON t.id = e.team_id"
                    + " WHERE e.event_type IN ('tower', 'inhibitor') GROUP BY ALL ORDER BY ALL"))
        .containsExactly(
            List.of("LOUD", "inhibitor", "2", "1"),
            List.of("LOUD", "tower", "8", "3"),
            List.of("paiN Gaming", "tower", "5", "3"));
    assertThat(
            query(
                db,
                "SELECT e.subtype, e.lane FROM game_events e WHERE e.event_type = 'tower'"
                    + " AND e.subtype = 'nexus'"))
        .containsExactly(List.of("nexus", "mid"), List.of("nexus", "mid"));
  }

  @Test
  void framesGiveTheGoldDifferenceAtFifteenMinutes() throws Exception {
    Path db = dir.resolve("cblolz.duckdb");
    transform(FIXTURE, db);

    // The query shape the player_frames COMMENT teaches.
    assertThat(
            query(
                db,
                "SELECT s.champion, a.total_gold - b.total_gold FROM player_frames a"
                    + " JOIN player_frames b ON b.game_id = a.game_id AND b.minute = a.minute"
                    + " AND b.role = a.role AND b.team_id <> a.team_id"
                    + " JOIN player_game_stats s ON s.game_id = a.game_id AND s.player_id = a.player_id"
                    + " WHERE a.minute = 15 AND a.role = 'mid' ORDER BY 1"))
        .containsExactly(List.of("Azir", "-1699"), List.of("Orianna", "1699"));
    assertThat(
            query(
                db,
                "SELECT DISTINCT min(minute), max(minute), count(*) FROM player_frames"
                    + " GROUP BY player_id"))
        .containsExactly(List.of("0", "36", "37"));
  }

  @Test
  void theGoldDifferenceExampleInTheCommentRuns() throws Exception {
    Path db = dir.resolve("cblolz.duckdb");
    transform(FIXTURE, db);
    String example =
        "SELECT a.player_id, a.total_gold - b.total_gold FROM player_frames a JOIN player_frames b"
            + " ON b.game_id = a.game_id AND b.minute = a.minute AND b.role = a.role"
            + " AND b.team_id <> a.team_id WHERE a.minute = 15";

    assertThat(query(db, "SELECT comment FROM duckdb_tables() WHERE table_name = 'player_frames'"))
        .singleElement()
        .satisfies(row -> assertThat(row.get(0)).contains(example));
    assertThat(query(db, example)).hasSize(10);
  }

  @Test
  void theWinRateExampleInTheTeamFramesCommentRuns() throws Exception {
    Path db = dir.resolve("cblolz.duckdb");
    transform(FIXTURE, db);
    String example =
        "SELECT round(avg(CASE WHEN g.winner_team_id = f.team_id THEN 100.0 ELSE 0 END), 2)"
            + " FROM team_frames f JOIN games g ON g.id = f.game_id"
            + " WHERE f.minute = 10 AND f.gold_diff >= 3000";

    assertThat(query(db, "SELECT comment FROM duckdb_tables() WHERE table_name = 'team_frames'"))
        .singleElement()
        .satisfies(row -> assertThat(row.get(0)).contains(example));
    // In the fixture game the team ahead at 10 minutes lost, so any lead gives 0%.
    assertThat(query(db, example.replace("3000", "0"))).containsExactly(List.of("0.0"));
  }

  @Test
  void killParticipantsAddUpToEachPlayersKillsDeathsAndAssists() throws Exception {
    Path db = dir.resolve("cblolz.duckdb");
    transform(FIXTURE, db);

    // The timeline agrees with the match totals (checked by the transform), so the table must too.
    assertThat(
            query(
                db,
                "SELECT count(*) FROM player_game_stats s JOIN (SELECT game_id, player_id,"
                    + " count(*) FILTER (WHERE involvement = 'kill') AS k,"
                    + " count(*) FILTER (WHERE involvement = 'death') AS d,"
                    + " count(*) FILTER (WHERE involvement = 'assist') AS a"
                    + " FROM kill_participants GROUP BY game_id, player_id) v"
                    + " USING (game_id, player_id)"
                    + " WHERE v.k = s.kills AND v.d = s.deaths AND v.a = s.assists"))
        .containsExactly(List.of("10"));
    // A solo kill is one for who killed and one for who died, and an execution is nobody's.
    assertThat(
            query(
                db,
                "SELECT count(*) FILTER (WHERE solo AND involvement = 'kill') ="
                    + " count(*) FILTER (WHERE solo AND involvement = 'death'),"
                    + " count(*) FILTER (WHERE solo) > 0,"
                    + " count(*) FILTER (WHERE solo AND involvement = 'assist')"
                    + " FROM kill_participants"))
        .containsExactly(List.of("true", "true", "0"));
  }

  @Test
  void purchasesLeaveOutUndoneItems() throws Exception {
    Path db = dir.resolve("cblolz.duckdb");
    transform(FIXTURE, db);

    // Azir bought item 2508 at 692 s, undid it, and bought it again at 809 s.
    assertThat(
            query(
                db,
                "SELECT c.game_time_seconds FROM item_purchases c JOIN player_game_stats s"
                    + " ON s.game_id = c.game_id AND s.player_id = c.player_id"
                    + " WHERE s.champion = 'Azir' AND c.item_id = 2508"))
        .containsExactly(List.of("809"));
  }

  @Test
  void anUndoWithoutAPurchaseIsAWarning() throws Exception {
    Path raw = copyFixture(dir);
    rewriteTimeline(
        raw,
        event -> {
          if ("ITEM_UNDO".equals(event.path("type").asText())
              && event.path("beforeId").asInt() == 2508) {
            ((ObjectNode) event).put("beforeId", 1);
          }
        });
    Path db = dir.resolve("cblolz.duckdb");

    Transformer.Report report = transform(raw, db);

    assertThat(report.warnings()).isOne();
    assertThat(report.rowCounts()).containsEntry("item_purchases", 313L);
  }

  @Test
  void refusesATimelineThatDisagreesWithTheMatchTotals() throws Exception {
    Path raw = copyFixture(dir);
    rewriteTimeline(
        raw,
        event -> {
          if ("BARON_NASHOR".equals(event.path("monsterType").asText())) {
            ((ObjectNode) event).put("killerTeamId", 200);
          }
        });

    assertThatThrownBy(() -> transform(raw, dir.resolve("cblolz.duckdb")))
        .hasMessageContaining(GAME)
        .hasMessageContaining("baron");
  }

  @Test
  void monsterKillsNoTeamGotAndPurchasesWithoutABuyerAreLeftOut() throws Exception {
    Path raw = copyFixture(dir);
    ObjectMapper json = new ObjectMapper();
    rewriteTimelineFile(
        raw,
        timeline -> {
          com.fasterxml.jackson.databind.node.ArrayNode events =
              (com.fasterxml.jackson.databind.node.ArrayNode)
                  timeline.path("frames").path(5).path("events");
          // A Void Grub that died with no team taking it, as Riot writes it (2024 on).
          events.add(
              json.createObjectNode()
                  .put("type", "ELITE_MONSTER_KILL")
                  .put("monsterType", "HORDE")
                  .put("killerId", 0)
                  .put("killerTeamId", 300)
                  .put("timestamp", 300000));
          // A purchase with no buyer at 0:00, as in some 2026 games.
          ((com.fasterxml.jackson.databind.node.ArrayNode)
                  timeline.path("frames").path(0).path("events"))
              .add(
                  json.createObjectNode()
                      .put("type", "ITEM_PURCHASED")
                      .put("itemId", 3865)
                      .put("participantId", 0)
                      .put("timestamp", 0));
        });
    Path db = dir.resolve("cblolz.duckdb");

    Transformer.Report report = transform(raw, db);

    assertThat(report.warnings()).isZero();
    assertThat(report.rowCounts())
        .containsEntry("game_events", 66L)
        .containsEntry("item_purchases", 312L);
  }

  @Test
  void aDeathToJungleMonstersOnlyIsNobodysKill() throws Exception {
    Path raw = copyFixture(dir);
    int[] killer = {0};
    rewriteTimelineFile(
        raw,
        timeline -> {
          for (JsonNode frame : timeline.path("frames")) {
            for (JsonNode event : frame.path("events")) {
              if (killer[0] == 0
                  && "CHAMPION_KILL".equals(event.path("type").asText())
                  && event.path("killerId").asInt() != 0
                  && event.path("assistingParticipantIds").isEmpty()
                  && event.path("timestamp").asLong() > 300_000) {
                killer[0] = event.path("killerId").asInt();
                ObjectNode kill = (ObjectNode) event;
                kill.put("killerId", 0);
                kill.putArray("victimDamageReceived")
                    .addObject()
                    .put("type", "MONSTER")
                    .put("name", "SRU_Red");
              }
            }
          }
        });
    // Riot leaves it out of the killer's and the team's kills (as in a 2022 game).
    Path file = raw.resolve("games/" + GAME + ".json.gz");
    ObjectMapper json = new ObjectMapper();
    JsonNode match;
    try (InputStream in = new GZIPInputStream(Files.newInputStream(file))) {
      match = json.readTree(in);
    }
    int team = 0;
    for (JsonNode p : match.path("participants")) {
      if (p.path("participantId").asInt() == killer[0]) {
        ((ObjectNode) p).put("kills", p.path("kills").asInt() - 1);
        team = p.path("teamId").asInt();
      }
    }
    for (JsonNode t : match.path("teams")) {
      if (t.path("teamId").asInt() == team) {
        ObjectNode champion = (ObjectNode) t.path("objectives").path("champion");
        champion.put("kills", champion.path("kills").asInt() - 1);
      }
    }
    try (OutputStream out = new GZIPOutputStream(Files.newOutputStream(file))) {
      json.writeValue(out, match);
    }
    Path db = dir.resolve("cblolz.duckdb");

    transform(raw, db);

    assertThat(
            query(
                db,
                "SELECT count(*) FROM game_events WHERE event_type = 'kill' AND team_id IS NULL"
                    + " AND player_id IS NULL"))
        .containsExactly(List.of("1"));
  }

  @Test
  void theRedSideCanDraftFirst() throws Exception {
    Path raw = copyFixture(dir);
    listRedSideFirst(raw);
    Path db = dir.resolve("cblolz.duckdb");

    transform(raw, db);

    assertThat(
            query(
                db,
                "SELECT p.draft_order, p.side, p.champion, t.name FROM picks_bans p"
                    + " JOIN teams t ON t.id = p.team_id WHERE p.draft_order IN (1, 2)"
                    + " ORDER BY 1"))
        .containsExactly(
            List.of("1", "red", "Skarner", "paiN Gaming"), List.of("2", "blue", "Yone", "LOUD"));
    assertThat(query(db, "SELECT side FROM picks_bans WHERE action = 'pick' ORDER BY draft_order"))
        .extracting(List::getFirst)
        .containsExactly("red", "blue", "blue", "red", "red", "blue", "blue", "red", "red", "blue");
  }

  @Test
  void stopsWhenRiotSaysTheOtherSideDraftedFirst() throws Exception {
    Path raw = copyFixture(dir);
    listRedSideFirst(raw);
    int[][] turns = {{1, 3, 5, 8, 10}, {2, 4, 6, 7, 9}};
    rewriteGameFile(
        raw,
        game -> {
          for (int team = 0; team < 2; team++) {
            ArrayNode bans = ((ObjectNode) game.path("teams").path(team)).putArray("bans");
            for (int turn : turns[team]) {
              bans.addObject().put("championId", 1).put("pickTurn", turn);
            }
          }
        });

    assertThatThrownBy(() -> transform(raw, dir.resolve("cblolz.duckdb")))
        .hasMessageContaining(GAME)
        .hasMessageContaining("disagree on who drafted first: paiN Gaming or LOUD");
  }

  /** Leaguepedia's Team1 is the team that drafts first: every Team1 field becomes Team2's. */
  private static void listRedSideFirst(Path raw) throws Exception {
    Path file = raw.resolve("cargo/picks_and_bans.json");
    replace(file, "\"Team1", "\"was1");
    replace(file, "\"Team2", "\"Team1");
    replace(file, "\"was1", "\"Team2");
  }

  @Test
  void aPickGetsThePlayerOfItsChampionWhateverLaneTheDraftNames() throws Exception {
    Path plain = dir.resolve("plain.duckdb");
    transform(FIXTURE, plain);
    Path raw = copyFixture(dir);
    // The 2018 lane swaps: the draft names the lane played, the scoreboard the player's role.
    Path file = raw.resolve("cargo/picks_and_bans.json");
    replace(file, "\"Team1Role1\"", "\"was1\"");
    replace(file, "\"Team1Role2\"", "\"Team1Role1\"");
    replace(file, "\"was1\"", "\"Team1Role2\"");
    Path db = dir.resolve("cblolz.duckdb");

    transform(raw, db);

    String picks = "SELECT draft_order, champion, role, player_id FROM picks_bans ORDER BY 1";
    assertThat(query(db, picks)).isEqualTo(query(plain, picks));
  }

  @Test
  void playersAreFoundByChampionWhateverOrderRiotListsThem() throws Exception {
    Path plain = dir.resolve("plain.duckdb");
    transform(FIXTURE, plain);
    Path raw = copyFixture(dir);
    rewriteGameFile(
        raw,
        game -> {
          ArrayNode participants = (ArrayNode) game.path("participants");
          participants.add(participants.remove(5));
          participants.insert(0, participants.remove(4));
        });
    Path db = dir.resolve("cblolz.duckdb");

    transform(raw, db);

    String stats =
        "SELECT player_id, role, champion, kills, deaths, gold FROM player_game_stats ORDER BY 1";
    assertThat(query(db, stats)).isEqualTo(query(plain, stats));
  }

  @Test
  void afterAnExecutionTheFirstBloodIsWhoeverRiotSaysItIs() throws Exception {
    // Riot credits the next kill (2021)...
    assertThat(firstBloodAfterAnExecution(true)).containsExactly(List.of("true"));
    // ...or nobody (2022): then it is the first death.
    assertThat(firstBloodAfterAnExecution(false)).containsExactly(List.of("false"));
  }

  /** Whether first_blood has a killer when the game opens with an execution of participant 1. */
  private List<List<String>> firstBloodAfterAnExecution(boolean credited) throws Exception {
    Path raw = copyFixture(Files.createTempDirectory(dir, "raw"));
    rewriteTimelineFile(
        raw,
        timeline ->
            ((ArrayNode) timeline.path("frames").path(1).path("events"))
                .insertObject(0)
                .put("type", "CHAMPION_KILL")
                .put("timestamp", 1_000)
                .put("killerId", 0)
                .put("victimId", 1));
    rewriteGameFile(
        raw,
        game -> {
          for (JsonNode p : game.path("participants")) {
            if (p.path("participantId").asInt() == 1) {
              ((ObjectNode) p).put("deaths", p.path("deaths").asInt() + 1);
            }
            if (!credited) {
              ((ObjectNode) p).put("firstBloodKill", false);
            }
          }
          ObjectNode kills =
              (ObjectNode) game.path("teams").path(1).path("objectives").path("champion");
          kills.put("kills", kills.path("kills").asInt() + 1);
        });
    Path db = dir.resolve("first-blood-" + credited + ".duckdb");
    transform(raw, db);
    return query(db, "SELECT player_id IS NOT NULL FROM game_events WHERE first_blood");
  }

  @Test
  void salesComeFromTheTimelineWithoutTheUndoneOnes() throws Exception {
    Path db = dir.resolve("cblolz.duckdb");
    Transformer.Report report = transform(FIXTURE, db);

    assertThat(report.rowCounts()).containsEntry("item_sales", 18L);
    assertThat(
            query(
                db,
                "SELECT c.game_time_seconds, c.item_id FROM item_sales c JOIN player_game_stats s"
                    + " ON s.game_id = c.game_id AND s.player_id = c.player_id"
                    + " WHERE s.champion = 'Azir' ORDER BY 1"))
        .containsExactly(List.of("1212", "2031"), List.of("1957", "1056"));

    // Ezreal sold two Total Biscuits (492 s and 493 s); the second becomes an undo of a sale.
    Path raw = copyFixture(dir);
    rewriteTimeline(
        raw,
        event -> {
          if ("ITEM_SOLD".equals(event.path("type").asText())
              && event.path("itemId").asInt() == 2010
              && event.path("timestamp").asLong() / 1000 == 493) {
            ((ObjectNode) event).put("type", "ITEM_UNDO").put("beforeId", 0).put("afterId", 2010);
            ((ObjectNode) event).remove("itemId");
          }
        });
    Path undone = dir.resolve("undone.duckdb");
    assertThat(transform(raw, undone).rowCounts()).containsEntry("item_sales", 16L);
    assertThat(
            query(
                undone,
                "SELECT count(*) FROM item_sales c JOIN player_game_stats s"
                    + " ON s.game_id = c.game_id AND s.player_id = c.player_id"
                    + " WHERE s.champion = 'Ezreal' AND c.item_id = 2010"))
        .containsExactly(List.of("0"));
  }

  @Test
  void levelUpsGiveTheExactSecondOfEachLevel() throws Exception {
    Path db = dir.resolve("cblolz.duckdb");
    Transformer.Report report = transform(FIXTURE, db);

    // Levels 2 up to each player's final level (18 + 15 + 17 + 16 + 14 + 18 + 15 + 15 + 15 + 12
    // = 155 levels, minus the 10 starting ones).
    assertThat(report.rowCounts()).containsEntry("level_ups", 145L);
    assertThat(
            query(
                db,
                "SELECT l.game_time_seconds FROM level_ups l JOIN player_game_stats s"
                    + " ON s.game_id = l.game_id AND s.player_id = l.player_id"
                    + " WHERE s.champion = 'Azir' AND l.level = 6"))
        .containsExactly(List.of("333"));
  }

  @Test
  void refusesALevelThatSkipsOne() throws Exception {
    Path raw = copyFixture(dir);
    rewriteTimeline(
        raw,
        event -> {
          if ("LEVEL_UP".equals(event.path("type").asText())
              && event.path("participantId").asInt() == 1
              && event.path("level").asInt() == 5) {
            ((ObjectNode) event).put("level", 6);
          }
        });

    assertThatThrownBy(() -> transform(raw, dir.resolve("cblolz.duckdb")))
        .hasMessageContaining(GAME)
        .hasMessageContaining("levels up to 6 after 4");
  }

  @Test
  void spellCastsHaveTheAbilitiesAndTheSummonerSpellsByName() throws Exception {
    Path db = dir.resolve("cblolz.duckdb");
    Transformer.Report report = transform(FIXTURE, db);

    assertThat(report.rowCounts()).containsEntry("spell_casts", 60L);
    assertThat(
            query(
                db,
                "SELECT s.champion, c.spell, c.casts FROM spell_casts c JOIN player_game_stats s"
                    + " ON s.game_id = c.game_id AND s.player_id = c.player_id"
                    + " WHERE (s.champion = 'Corki' AND c.spell = 'R')"
                    + " OR (s.role = 'jungle' AND c.spell = 'Smite') ORDER BY 1"))
        .containsExactly(
            List.of("Corki", "R", "109"),
            List.of("Nocturne", "Smite", "19"),
            List.of("Sejuani", "Smite", "22"));
  }

  @Test
  void refusesSummonerSpellsTheScoreboardDoesNotHave() throws Exception {
    Path raw = copyFixture(dir);
    rewriteGameFile(
        raw,
        game -> {
          for (JsonNode p : game.path("participants")) {
            if ("Corki".equals(p.path("championName").asText())) {
              ((ObjectNode) p).put("spell1Id", 14);
            }
          }
        });

    assertThatThrownBy(() -> transform(raw, dir.resolve("cblolz.duckdb")))
        .hasMessageContaining(GAME)
        .hasMessageContaining("Riot gives summoner spells [Flash, Ignite]");
  }

  @Test
  void framesHaveEachPlayersPositionAndTeamFramesTheGoldDifference() throws Exception {
    Path db = dir.resolve("cblolz.duckdb");
    transform(FIXTURE, db);

    assertThat(
            query(
                db,
                "SELECT f.position_x, f.position_y FROM player_frames f JOIN player_game_stats s"
                    + " ON s.game_id = f.game_id AND s.player_id = f.player_id"
                    + " WHERE s.champion = 'Azir' AND f.minute = 5"))
        .containsExactly(List.of("7006", "7569"));
    // Both teams start in their own half, and later each one is seen in the other's.
    assertThat(
            query(
                db,
                "SELECT count(*) FILTER (WHERE f.enemy_half AND f.minute = 0),"
                    + " count(DISTINCT f.team_id) FILTER (WHERE f.enemy_half)"
                    + " FROM player_frames f"))
        .containsExactly(List.of("0", "2"));
    // team_frames adds up each team's players and subtracts the other team, minute by minute.
    assertThat(
            query(
                db,
                "SELECT count(*), count(*) FILTER (WHERE f.gold = p.gold AND f.gold_diff = p.diff)"
                    + " FROM team_frames f JOIN (SELECT game_id, team_id, minute,"
                    + " sum(total_gold) AS gold, 2 * sum(total_gold) - sum(sum(total_gold))"
                    + " OVER (PARTITION BY game_id, minute) AS diff FROM player_frames"
                    + " GROUP BY game_id, team_id, minute) p USING (game_id, team_id, minute)"))
        .containsExactly(List.of("74", "74"));
  }

  private static void rewriteGameFile(Path raw, Consumer<JsonNode> change) throws Exception {
    Path file = raw.resolve("games/" + GAME + ".json.gz");
    ObjectMapper json = new ObjectMapper();
    JsonNode game;
    try (InputStream in = new GZIPInputStream(Files.newInputStream(file))) {
      game = json.readTree(in);
    }
    change.accept(game);
    try (OutputStream out = new GZIPOutputStream(Files.newOutputStream(file))) {
      json.writeValue(out, game);
    }
  }

  private static void rewriteTimelineFile(Path raw, Consumer<JsonNode> change) throws Exception {
    Path file = raw.resolve("timelines/" + GAME + ".json.gz");
    ObjectMapper json = new ObjectMapper();
    JsonNode timeline;
    try (InputStream in = new GZIPInputStream(Files.newInputStream(file))) {
      timeline = json.readTree(in);
    }
    change.accept(timeline);
    try (OutputStream out = new GZIPOutputStream(Files.newOutputStream(file))) {
      json.writeValue(out, timeline);
    }
  }

  @Test
  void anAcceptedGameWarnsInsteadOfStoppingAndMustStillDisagree() throws Exception {
    List<TransformProperties.AcceptedMismatch> accepted =
        List.of(new TransformProperties.AcceptedMismatch(GAME, "Riot data error"));
    assertThatThrownBy(() ->
            transform(
                FIXTURE,
                dir.resolve("cblolz.duckdb"),
                List.of(),
                TestDatabase.FIXTURE_STAGES,
                accepted))
        .hasMessageContaining("passes every check");

    Path raw = copyFixture(dir);
    rewriteTimeline(
        raw,
        event -> {
          if ("BARON_NASHOR".equals(event.path("monsterType").asText())) {
            ((ObjectNode) event).put("killerTeamId", 200);
          }
        });
    Transformer.Report report =
        transform(
            raw, dir.resolve("other.duckdb"), List.of(), TestDatabase.FIXTURE_STAGES, accepted);

    assertThat(report.warnings()).isEqualTo(2);
  }

  private static void replace(Path file, String from, String to) throws Exception {
    String text = Files.readString(file);
    assertThat(text).contains(from);
    Files.writeString(file, text.replace(from, to));
  }

  private static void rewriteTimeline(Path raw, Consumer<JsonNode> change) throws Exception {
    Path file = raw.resolve("timelines/" + GAME + ".json.gz");
    ObjectMapper json = new ObjectMapper();
    JsonNode timeline;
    try (InputStream in = new GZIPInputStream(Files.newInputStream(file))) {
      timeline = json.readTree(in);
    }
    for (JsonNode frame : timeline.path("frames")) {
      frame.path("events").forEach(change);
    }
    try (OutputStream out = new GZIPOutputStream(Files.newOutputStream(file))) {
      json.writeValue(out, timeline);
    }
  }
}
