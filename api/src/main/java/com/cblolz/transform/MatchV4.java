package com.cblolz.transform;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Riot's match-v4 JSON (games before 2022) in the shape of match-v5, so the rest of the transform
 * reads one format. What v4 does not have becomes an explicit JSON null ("unknown"), never a zero:
 * {@link Transformer#intOrNull} takes it, while a field that is simply missing still stops the
 * build.
 *
 * <p>Not in v4 at all: healing and shielding of allies, stolen objectives, time dead, casts of
 * abilities and summoner spells, challenges, turret plates, kill bounties, the damage in timeline
 * frames and the moment of each level.
 */
final class MatchV4 {

  /** On a converted timeline: it has no LEVEL_UP events, so none are missing. */
  static final String WITHOUT_LEVEL_UPS = "withoutLevelUps";

  /** Player stats of v5 that v4 does not have. */
  private static final List<String> UNKNOWN_STATS =
      List.of(
          "totalHealsOnTeammates",
          "totalDamageShieldedOnTeammates",
          "objectivesStolen",
          "totalTimeSpentDead",
          "spell1Casts",
          "spell2Casts",
          "spell3Casts",
          "spell4Casts",
          "summoner1Casts",
          "summoner2Casts");

  private static final JsonNodeFactory JSON = JsonNodeFactory.instance;

  private MatchV4() {}

  /** Whether a match JSON is v4: only there are the players' names apart from their stats. */
  static boolean is(JsonNode match) {
    return match.has("participantIdentities");
  }

  /**
   * The match JSON, as v5 has it.
   *
   * @param timeline the v4 timeline: only it knows who assisted the first blood
   */
  static JsonNode match(JsonNode v4, JsonNode timeline) {
    ObjectNode match = JSON.objectNode();
    match.set("gameVersion", v4.path("gameVersion"));
    match.set("gameDuration", v4.path("gameDuration"));
    ArrayNode participants = match.putArray("participants");
    Map<Integer, Integer> deaths = new HashMap<>();
    Set<Integer> firstBloodAssists = firstBloodAssists(timeline);
    for (JsonNode p : v4.path("participants")) {
      ObjectNode participant = participant(p);
      // Always false in v4, whoever assisted.
      participant.put(
          "firstBloodAssist",
          firstBloodAssists.contains(Transformer.requiredInt(p, "participantId")));
      participants.add(participant);
      deaths.merge(
          Transformer.requiredInt(p, "teamId"),
          Transformer.requiredInt(p.path("stats"), "deaths"),
          (a, b) -> a + b);
    }
    ArrayNode teams = match.putArray("teams");
    for (JsonNode team : v4.path("teams")) {
      int id = Transformer.requiredInt(team, "teamId");
      // v5 counts an execution as a kill of the other team; v4 has no team kills.
      teams.add(team(team, deaths.getOrDefault(id == 100 ? 200 : 100, 0)));
    }
    return match;
  }

  /** Who assisted the first kill made by a player, the one v4 gives the first blood for. */
  private static Set<Integer> firstBloodAssists(JsonNode timeline) {
    Set<Integer> assists = new HashSet<>();
    for (JsonNode frame : timeline.path("frames")) {
      for (JsonNode event : frame.path("events")) {
        if ("CHAMPION_KILL".equals(event.path("type").asText())
            && event.path("killerId").asInt() != 0) {
          event.path("assistingParticipantIds").forEach(id -> assists.add(id.asInt()));
          return assists;
        }
      }
    }
    return assists;
  }

  private static ObjectNode participant(JsonNode v4) {
    ObjectNode p = JSON.objectNode();
    p.setAll((ObjectNode) v4.path("stats"));
    for (String field : List.of("participantId", "teamId", "championId", "spell1Id", "spell2Id")) {
      p.set(field, v4.path(field));
    }
    UNKNOWN_STATS.forEach(p::putNull);
    // Runes: v5 lists the picks per tree, the keystone first.
    ArrayNode styles = p.putObject("perks").putArray("styles");
    ObjectNode primary = styles.addObject();
    primary.set("style", v4.path("stats").path("perkPrimaryStyle"));
    primary.putArray("selections").addObject().set("perk", v4.path("stats").path("perk0"));
    styles.addObject().set("style", v4.path("stats").path("perkSubStyle"));
    return p;
  }

  private static ObjectNode team(JsonNode v4, int kills) {
    ObjectNode team = JSON.objectNode();
    team.set("teamId", v4.path("teamId"));
    String win = v4.path("win").asText();
    if (!"Win".equals(win) && !"Fail".equals(win)) {
      throw new IllegalStateException("Unknown match-v4 result '" + win + "'");
    }
    team.put("win", "Win".equals(win));
    ObjectNode objectives = team.putObject("objectives");
    objectives
        .putObject("champion")
        .put("kills", kills)
        .put("first", required(v4, "firstBlood").asBoolean());
    objective(objectives, "tower", v4, "towerKills", "firstTower");
    objective(objectives, "inhibitor", v4, "inhibitorKills", "firstInhibitor");
    objective(objectives, "dragon", v4, "dragonKills", "firstDragon");
    objective(objectives, "baron", v4, "baronKills", "firstBaron");
    objective(objectives, "riftHerald", v4, "riftHeraldKills", "firstRiftHerald");
    return team;
  }

  private static void objective(
      ObjectNode objectives, String name, JsonNode v4, String kills, String first) {
    objectives
        .putObject(name)
        .put("kills", Transformer.requiredInt(v4, kills))
        .put("first", required(v4, first).asBoolean());
  }

  private static JsonNode required(JsonNode node, String field) {
    if (!node.path(field).isBoolean()) {
      throw new IllegalStateException("Missing boolean field " + field);
    }
    return node.path(field);
  }

  /**
   * The timeline, as v5 has it. A v4 timeline ends at the last complete minute, a v5 one adds a
   * last frame when the game ends: an empty one is added here.
   *
   * @param match the match JSON, v4 or converted
   */
  static JsonNode timeline(JsonNode v4, JsonNode match) {
    ObjectNode timeline = JSON.objectNode();
    timeline.put(WITHOUT_LEVEL_UPS, true);
    ArrayNode frames = timeline.putArray("frames");
    Map<Integer, Integer> teams = new HashMap<>();
    for (JsonNode p : match.path("participants")) {
      teams.put(p.path("participantId").asInt(), p.path("teamId").asInt());
    }
    for (JsonNode v4Frame : v4.path("frames")) {
      ObjectNode frame = frames.addObject();
      frame.set("timestamp", v4Frame.path("timestamp"));
      ObjectNode states = frame.putObject("participantFrames");
      for (JsonNode v4State : v4Frame.path("participantFrames")) {
        ObjectNode state = ((ObjectNode) v4State).deepCopy();
        state.putObject("damageStats").putNull("totalDamageDoneToChampions");
        states.set(String.valueOf(Transformer.requiredInt(v4State, "participantId")), state);
      }
      ArrayNode events = frame.putArray("events");
      for (JsonNode v4Event : v4Frame.path("events")) {
        ObjectNode event = ((ObjectNode) v4Event).deepCopy();
        switch (event.path("type").asText()) {
          case "CHAMPION_KILL" -> event.putNull("bounty").putNull("shutdownBounty");
          // The team only comes through the killer; 300 is Riot's number for "no team".
          case "ELITE_MONSTER_KILL" ->
              event.put("killerTeamId", teams.getOrDefault(event.path("killerId").asInt(), 300));
          default -> {
            // The same in both.
          }
        }
        events.add(event);
      }
    }
    long end = Transformer.requiredInt(match, "gameDuration") * 1000L;
    ObjectNode last = frames.addObject().put("timestamp", end);
    last.putArray("events").addObject().put("type", "GAME_END").put("timestamp", end);
    return timeline;
  }
}
