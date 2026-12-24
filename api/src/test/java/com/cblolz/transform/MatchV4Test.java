package com.cblolz.transform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

/** Match-v4 JSON (2021 and before) in the shape of match-v5. */
class MatchV4Test {

  private static final ObjectMapper JSON = new ObjectMapper();

  private static final String MATCH =
      """
      {"gameVersion": "10.11.322.2991", "gameDuration": 125,
       "participantIdentities": [{"participantId": 1}, {"participantId": 6}],
       "participants": [
         {"participantId": 1, "teamId": 100, "championId": 266, "spell1Id": 4, "spell2Id": 12,
          "stats": {"participantId": 1, "win": true, "kills": 1, "deaths": 1, "perk0": 8010,
                    "perkPrimaryStyle": 8000, "perkSubStyle": 8100}},
         {"participantId": 6, "teamId": 200, "championId": 2, "spell1Id": 4, "spell2Id": 14,
          "stats": {"participantId": 6, "win": false, "kills": 0, "deaths": 1, "perk0": 8229,
                    "perkPrimaryStyle": 8200, "perkSubStyle": 8400}}],
       "teams": [
         {"teamId": 100, "win": "Win", "firstBlood": true, "firstTower": true,
          "firstInhibitor": false, "firstBaron": false, "firstDragon": false,
          "firstRiftHerald": true, "towerKills": 9, "inhibitorKills": 1, "baronKills": 0,
          "dragonKills": 0, "riftHeraldKills": 1},
         {"teamId": 200, "win": "Fail", "firstBlood": false, "firstTower": false,
          "firstInhibitor": false, "firstBaron": false, "firstDragon": true,
          "firstRiftHerald": false, "towerKills": 2, "inhibitorKills": 0, "baronKills": 0,
          "dragonKills": 1, "riftHeraldKills": 0}]}
      """;

  private static final String TIMELINE =
      """
      {"frameInterval": 60000, "frames": [
        {"timestamp": 0, "events": [], "participantFrames": {
          "1": {"participantId": 6, "totalGold": 500}, "2": {"participantId": 1, "totalGold": 501}}},
        {"timestamp": 60000, "participantFrames": {}, "events": [
          {"type": "CHAMPION_KILL", "timestamp": 61000, "killerId": 1, "victimId": 6},
          {"type": "ELITE_MONSTER_KILL", "timestamp": 62000, "killerId": 6,
           "monsterType": "DRAGON", "monsterSubType": "FIRE_DRAGON"},
          {"type": "ELITE_MONSTER_KILL", "timestamp": 63000, "killerId": 0,
           "monsterType": "RIFTHERALD"}]}]}
      """;

  @Test
  void statsRunesAndObjectivesGoWhereV5HasThem() throws Exception {
    JsonNode v4 = JSON.readTree(MATCH);
    assertThat(MatchV4.is(v4)).isTrue();

    JsonNode match = MatchV4.match(v4, JSON.readTree(TIMELINE));

    assertThat(MatchV4.is(match)).isFalse();
    assertThat(match.path("gameDuration").asInt()).isEqualTo(125);
    JsonNode player = match.path("participants").path(0);
    assertThat(player.path("championId").asInt()).isEqualTo(266);
    assertThat(player.path("kills").asInt()).isEqualTo(1);
    JsonNode styles = player.path("perks").path("styles");
    assertThat(styles.path(0).path("style").asInt()).isEqualTo(8000);
    assertThat(styles.path(0).path("selections").path(0).path("perk").asInt()).isEqualTo(8010);
    assertThat(styles.path(1).path("style").asInt()).isEqualTo(8100);

    JsonNode blue = match.path("teams").path(0);
    assertThat(blue.path("win").asBoolean()).isTrue();
    assertThat(blue.path("objectives").path("tower").path("kills").asInt()).isEqualTo(9);
    assertThat(blue.path("objectives").path("tower").path("first").asBoolean()).isTrue();
    // An execution counts for the other team, as in v5: red killed nobody, yet blue died once.
    JsonNode red = match.path("teams").path(1);
    assertThat(red.path("win").asBoolean()).isFalse();
    assertThat(red.path("objectives").path("champion").path("kills").asInt()).isEqualTo(1);
  }

  @Test
  void whatV4LacksIsUnknownNotZeroNorMissing() throws Exception {
    JsonNode player =
        MatchV4.match(JSON.readTree(MATCH), JSON.readTree(TIMELINE)).path("participants").path(0);

    for (String field : new String[] {"objectivesStolen", "totalTimeSpentDead", "spell1Casts"}) {
      assertThat(Transformer.intOrNull(player, field)).as(field).isNull();
    }
    assertThatThrownBy(() -> Transformer.intOrNull(player, "visionScore"))
        .hasMessageContaining("visionScore");
  }

  @Test
  void aTimelineGetsItsEndTheKillersTeamsAndPlayersByTheirOwnId() throws Exception {
    JsonNode frames =
        MatchV4.timeline(JSON.readTree(TIMELINE), JSON.readTree(MATCH)).path("frames");

    assertThat(frames).hasSize(3);
    // The key is not always the participant: the id inside is.
    assertThat(frames.path(0).path("participantFrames").path("1").path("totalGold").asInt())
        .isEqualTo(501);
    JsonNode events = frames.path(1).path("events");
    assertThat(events.path(0).path("bounty").isNull()).isTrue();
    assertThat(events.path(1).path("killerTeamId").asInt()).isEqualTo(200);
    assertThat(events.path(2).path("killerTeamId").asInt()).isEqualTo(300);
    JsonNode end = frames.path(2);
    assertThat(end.path("timestamp").asInt()).isEqualTo(125_000);
    assertThat(end.path("events").path(0).path("type").asText()).isEqualTo("GAME_END");
  }

  @Test
  void anUnknownResultStops() throws Exception {
    JsonNode v4 = JSON.readTree(MATCH.replace("\"Fail\"", "\"Remake\""));
    assertThatThrownBy(() -> MatchV4.match(v4, JSON.readTree(TIMELINE)))
        .hasMessageContaining("Remake");
  }
}
