package com.cblolz.transform;

import com.cblolz.transform.Tables.GameEvents;
import com.cblolz.transform.Tables.ItemPurchases;
import com.cblolz.transform.Tables.ItemSales;
import com.cblolz.transform.Tables.LevelUps;
import com.cblolz.transform.Tables.PlayerFrames;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Rows for game_events, player_frames, item_purchases, item_sales and level_ups from one game's
 * Riot timeline, checked against the end-of-game totals of the match JSON: kills, deaths and
 * assists per player, objectives and structures per team, who drew first blood and each player's
 * final level. A mismatch throws. Wards stay out: the timeline misses many placements (2026-12-14
 * survey).
 */
final class TimelineRows {

  /** A Riot participant (1 to 10) resolved to the database ids. */
  record Participant(int playerId, int teamId, String side, String role) {}

  private static final Map<String, String> MONSTERS =
      Map.of(
          "DRAGON", "dragon",
          "BARON_NASHOR", "baron",
          "RIFTHERALD", "rift_herald",
          "HORDE", "void_grub",
          "ATAKHAN", "atakhan");

  private static final Map<String, String> DRAGONS =
      Map.of(
          "FIRE_DRAGON", "Infernal",
          "EARTH_DRAGON", "Mountain",
          "WATER_DRAGON", "Ocean",
          "AIR_DRAGON", "Cloud",
          "HEXTECH_DRAGON", "Hextech",
          "CHEMTECH_DRAGON", "Chemtech",
          "ELDER_DRAGON", "Elder");

  private static final Map<String, String> TOWERS =
      Map.of(
          "OUTER_TURRET", "outer",
          "INNER_TURRET", "inner",
          "BASE_TURRET", "base",
          "NEXUS_TURRET", "nexus");

  private static final Map<String, String> LANES =
      Map.of("TOP_LANE", "top", "MID_LANE", "mid", "BOT_LANE", "bot");

  /** Riot objective names in the match JSON, per event type of game_events. */
  private static final Map<String, String> OBJECTIVES =
      Map.of(
          "kill", "champion",
          "dragon", "dragon",
          "baron", "baron",
          "rift_herald", "riftHerald",
          "void_grub", "horde",
          "atakhan", "atakhan",
          "tower", "tower",
          "inhibitor", "inhibitor");

  /** A minute frame must be this close to its minute mark (the Riot frames drift ~1 s). */
  private static final long FRAME_TOLERANCE_MS = 5_000;

  final List<Row> events = new ArrayList<>();
  final List<Row> frames = new ArrayList<>();
  final List<Row> purchases = new ArrayList<>();
  final List<Row> sales = new ArrayList<>();
  final List<Row> levelUps = new ArrayList<>();

  /** Purchase undos without a matching earlier purchase (none in the 2025 data). */
  int unmatchedUndos;

  /** Sale undos without a matching earlier sale (Riot also logs them after some purchases). */
  int unmatchedSaleUndos;

  /** Monster kills no team got (killer team 300). */
  int unclaimedMonsters;

  /** ITEM_PURCHASED events with participant 0, left out. */
  int purchasesWithoutBuyer;

  /** Checks that failed on an accepted game (see {@link #acceptingMismatches()}). */
  final List<String> mismatches = new ArrayList<>();

  private boolean acceptMismatches;

  private final String gameId;
  private final Map<Integer, Participant> participants;
  private final Map<Integer, Integer> teamIds;

  /**
   * @param participants Riot participantId to database ids
   * @param teamIds Riot teamId (100 blue, 200 red) to teams.id
   */
  TimelineRows(
      String gameId, Map<Integer, Participant> participants, Map<Integer, Integer> teamIds) {
    this.gameId = gameId;
    this.participants = participants;
    this.teamIds = teamIds;
  }

  /** For a game in transform.accepted-mismatches: the match checks collect instead of throwing. */
  TimelineRows acceptingMismatches() {
    acceptMismatches = true;
    return this;
  }

  private void mismatch(String message) {
    if (!acceptMismatches) {
      throw new IllegalStateException(message);
    }
    mismatches.add(message);
  }

  TimelineRows read(JsonNode timeline, JsonNode riot) {
    JsonNode allFrames = timeline.path("frames");
    if (allFrames.isEmpty()) {
      throw new IllegalStateException("Timeline has no frames");
    }
    // When a game opens with an execution, Riot gives the first blood to nobody (one game of 2022)
    // or to the next kill (one of 2021): the match JSON says which.
    boolean firstBloodHasPlayer = false;
    for (JsonNode p : riot.path("participants")) {
      firstBloodHasPlayer |= p.path("firstBloodKill").asBoolean();
    }
    boolean firstBloodDone = false;
    for (JsonNode frame : allFrames) {
      for (JsonNode event : frame.path("events")) {
        switch (event.path("type").asText()) {
          case "CHAMPION_KILL" -> {
            boolean counts = event.path("killerId").asInt() != 0 || !firstBloodHasPlayer;
            addKill(event, counts && !firstBloodDone);
            firstBloodDone |= counts;
          }
          case "ELITE_MONSTER_KILL" -> addMonster(event);
          case "BUILDING_KILL" -> addBuilding(event);
          case "TURRET_PLATE_DESTROYED" -> addPlate(event);
          case "ITEM_PURCHASED" -> addPurchase(event);
          case "ITEM_UNDO" -> undo(event);
          case "ITEM_SOLD" -> addSale(event);
          case "LEVEL_UP" -> addLevelUp(event);
          default -> {
            // Wards, skills, destroyed items and pauses stay in raw/ only.
          }
        }
      }
    }
    addFrames(allFrames);
    check(riot, !timeline.path(MatchV4.WITHOUT_LEVEL_UPS).asBoolean());
    return this;
  }

  private void addKill(JsonNode event, boolean firstBlood) {
    int killer = event.path("killerId").asInt();
    Participant victim = participant(event.path("victimId").asInt(), "victimId");
    Row row = event(event, "kill", null);
    // An execution (death to a tower or minion) has killerId 0: the kill goes to the other team.
    // A death to jungle monsters alone is nobody's kill, and Riot's team kills leave it out (one
    // game, 2022).
    Integer team =
        killer != 0
            ? Integer.valueOf(participant(killer, "killerId").teamId())
            : diedToMonstersOnly(event) ? null : Integer.valueOf(opponent(victim.teamId()));
    row.set(GameEvents.TEAM_ID, team);
    row.set(GameEvents.PLAYER_ID, killer == 0 ? null : participant(killer, "killerId").playerId());
    row.set(GameEvents.VICTIM_PLAYER_ID, victim.playerId());
    row.set(GameEvents.FIRST_BLOOD, firstBlood);
    row.set(GameEvents.BOUNTY_GOLD, goldOrNull(event, "bounty"));
    row.set(GameEvents.SHUTDOWN_GOLD, goldOrNull(event, "shutdownBounty"));
    finish(row, event, null);
  }

  /** Gold of a kill: 0 when Riot leaves it out, NULL when it is unknown ({@link MatchV4}). */
  private static Integer goldOrNull(JsonNode kill, String field) {
    return kill.path(field).isNull() ? null : Integer.valueOf(kill.path(field).asInt(0));
  }

  private static boolean diedToMonstersOnly(JsonNode kill) {
    JsonNode damage = kill.path("victimDamageReceived");
    if (damage.isEmpty()) {
      return false;
    }
    for (JsonNode source : damage) {
      if (!"MONSTER".equals(source.path("type").asText())) {
        return false;
      }
    }
    return true;
  }

  private void addMonster(JsonNode event) {
    if (!teamIds.containsKey(event.path("killerTeamId").asInt())) {
      // Killer team 300 is neutral: no team took it (a Void Grub that died to the jungle, 2024).
      // The match JSON does not count it either, which check() confirms.
      unclaimedMonsters++;
      return;
    }
    String type = known(MONSTERS, event.path("monsterType").asText(), "monster type");
    String subtype = "dragon".equals(type) ? dragon(event.path("monsterSubType").asText()) : null;
    Row row = event(event, type, subtype);
    row.set(GameEvents.TEAM_ID, team(event.path("killerTeamId").asInt()));
    row.set(GameEvents.PLAYER_ID, playerOrNull(event.path("killerId").asInt()));
    finish(row, event, null);
  }

  private void addBuilding(JsonNode event) {
    String building = event.path("buildingType").asText();
    String type =
        switch (building) {
          case "TOWER_BUILDING" -> "tower";
          case "INHIBITOR_BUILDING" -> "inhibitor";
          default -> throw new IllegalStateException("Unknown building type " + building);
        };
    String subtype =
        "tower".equals(type) ? known(TOWERS, event.path("towerType").asText(), "tower type") : null;
    Row row = event(event, type, subtype);
    // teamId is the team that lost the structure.
    row.set(GameEvents.TEAM_ID, opponent(team(event.path("teamId").asInt())));
    row.set(GameEvents.PLAYER_ID, playerOrNull(event.path("killerId").asInt()));
    finish(row, event, known(LANES, event.path("laneType").asText(), "lane"));
  }

  private void addPlate(JsonNode event) {
    Row row = event(event, "turret_plate", null);
    row.set(GameEvents.TEAM_ID, opponent(team(event.path("teamId").asInt())));
    row.set(GameEvents.PLAYER_ID, playerOrNull(event.path("killerId").asInt()));
    finish(row, event, known(LANES, event.path("laneType").asText(), "lane"));
  }

  /** Starts a game_events row with the columns every event has, in schema order. */
  private Row event(JsonNode event, String type, String subtype) {
    Row row = GameEvents.TABLE.row();
    row.set(GameEvents.GAME_ID, gameId);
    row.set(GameEvents.GAME_TIME_SECONDS, seconds(event));
    row.set(GameEvents.EVENT_TYPE, type);
    row.set(GameEvents.SUBTYPE, subtype);
    row.set(GameEvents.TEAM_ID, null);
    row.set(GameEvents.PLAYER_ID, null);
    row.set(GameEvents.VICTIM_PLAYER_ID, null);
    row.set(GameEvents.ASSISTING_PLAYER_IDS, null);
    row.set(GameEvents.LANE, null);
    row.set(GameEvents.FIRST_BLOOD, false);
    row.set(GameEvents.BOUNTY_GOLD, null);
    row.set(GameEvents.SHUTDOWN_GOLD, null);
    return row;
  }

  private void finish(Row row, JsonNode event, String lane) {
    List<Integer> assists = new ArrayList<>();
    for (JsonNode id : event.path("assistingParticipantIds")) {
      assists.add(participant(id.asInt(), "assistingParticipantIds").playerId());
    }
    row.set(GameEvents.ASSISTING_PLAYER_IDS, assists);
    row.set(GameEvents.LANE, lane);
    JsonNode position = event.path("position");
    row.set(
        GameEvents.POSITION_X, position.path("x").isNumber() ? position.path("x").asInt() : null);
    row.set(
        GameEvents.POSITION_Y, position.path("y").isNumber() ? position.path("y").asInt() : null);
    events.add(row);
  }

  private void addPurchase(JsonNode event) {
    if (event.path("participantId").asInt() == 0) {
      // Seen at 0:00 in 2026 games (a support item with no buyer): no player bought it.
      purchasesWithoutBuyer++;
      return;
    }
    Participant buyer = participant(event.path("participantId").asInt(), "participantId");
    Row row = ItemPurchases.TABLE.row();
    row.set(ItemPurchases.GAME_ID, gameId);
    row.set(ItemPurchases.PLAYER_ID, buyer.playerId());
    row.set(ItemPurchases.TEAM_ID, buyer.teamId());
    row.set(ItemPurchases.GAME_TIME_SECONDS, seconds(event));
    row.set(ItemPurchases.ITEM_ID, event.path("itemId").asInt());
    purchases.add(row);
  }

  private void addSale(JsonNode event) {
    Participant seller = participant(event.path("participantId").asInt(), "participantId");
    Row row = ItemSales.TABLE.row();
    row.set(ItemSales.GAME_ID, gameId);
    row.set(ItemSales.PLAYER_ID, seller.playerId());
    row.set(ItemSales.TEAM_ID, seller.teamId());
    row.set(ItemSales.GAME_TIME_SECONDS, seconds(event));
    row.set(ItemSales.ITEM_ID, event.path("itemId").asInt());
    sales.add(row);
  }

  private void addLevelUp(JsonNode event) {
    Participant p = participant(event.path("participantId").asInt(), "participantId");
    Row row = LevelUps.TABLE.row();
    row.set(LevelUps.GAME_ID, gameId);
    row.set(LevelUps.PLAYER_ID, p.playerId());
    row.set(LevelUps.TEAM_ID, p.teamId());
    row.set(LevelUps.GAME_TIME_SECONDS, seconds(event));
    row.set(LevelUps.LEVEL, event.path("level").asInt());
    levelUps.add(row);
  }

  /**
   * An undo with beforeId = item and afterId = 0 takes back that player's latest purchase of the
   * item; one with beforeId = 0 and afterId = item takes back the latest sale of the item.
   */
  private void undo(JsonNode event) {
    int before = event.path("beforeId").asInt();
    int after = event.path("afterId").asInt();
    int player = participant(event.path("participantId").asInt(), "participantId").playerId();
    int time = seconds(event);
    if (before != 0 && after == 0) {
      if (!removeLatest(
          purchases,
          player,
          before,
          time,
          ItemPurchases.PLAYER_ID,
          ItemPurchases.ITEM_ID,
          ItemPurchases.GAME_TIME_SECONDS)) {
        unmatchedUndos++;
      }
    } else if (before == 0 && after != 0) {
      if (!removeLatest(
          sales,
          player,
          after,
          time,
          ItemSales.PLAYER_ID,
          ItemSales.ITEM_ID,
          ItemSales.GAME_TIME_SECONDS)) {
        unmatchedSaleUndos++;
      }
    }
  }

  /** Removes the player's latest row of {@code item} at or before {@code time}. */
  private static boolean removeLatest(
      List<Row> rows,
      int player,
      int item,
      int time,
      Column<Integer> playerColumn,
      Column<Integer> itemColumn,
      Column<Integer> timeColumn) {
    for (int i = rows.size() - 1; i >= 0; i--) {
      Row row = rows.get(i);
      if (row.get(playerColumn) == player
          && row.get(itemColumn) == item
          && row.get(timeColumn) <= time) {
        rows.remove(i);
        return true;
      }
    }
    return false;
  }

  /** One row per player per complete minute. The last frame is the end of the game: skipped. */
  private void addFrames(JsonNode allFrames) {
    for (int minute = 0; minute < allFrames.size() - 1; minute++) {
      JsonNode frame = allFrames.path(minute);
      long drift = Math.abs(frame.path("timestamp").asLong() - minute * 60_000L);
      if (drift > FRAME_TOLERANCE_MS) {
        throw new IllegalStateException(
            "Frame %d is %d ms away from minute %d".formatted(minute, drift, minute));
      }
      for (Map.Entry<Integer, Participant> entry : participants.entrySet()) {
        JsonNode state = frame.path("participantFrames").path(String.valueOf(entry.getKey()));
        if (state.isMissingNode()) {
          throw new IllegalStateException(
              "Frame %d has no participant %d".formatted(minute, entry.getKey()));
        }
        Participant p = entry.getValue();
        int jungle = Transformer.requiredInt(state, "jungleMinionsKilled");
        Row row = PlayerFrames.TABLE.row();
        row.set(PlayerFrames.GAME_ID, gameId);
        row.set(PlayerFrames.PLAYER_ID, p.playerId());
        row.set(PlayerFrames.TEAM_ID, p.teamId());
        row.set(PlayerFrames.ROLE, p.role());
        row.set(PlayerFrames.MINUTE, minute);
        row.set(PlayerFrames.TOTAL_GOLD, Transformer.requiredInt(state, "totalGold"));
        row.set(PlayerFrames.CURRENT_GOLD, Transformer.requiredInt(state, "currentGold"));
        row.set(PlayerFrames.XP, Transformer.requiredInt(state, "xp"));
        row.set(PlayerFrames.LEVEL, Transformer.requiredInt(state, "level"));
        row.set(PlayerFrames.CS, Transformer.requiredInt(state, "minionsKilled") + jungle);
        row.set(PlayerFrames.JUNGLE_CS, jungle);
        row.set(
            PlayerFrames.DAMAGE_TO_CHAMPIONS,
            Transformer.intOrNull(state.path("damageStats"), "totalDamageDoneToChampions"));
        int x = Transformer.requiredInt(state.path("position"), "x");
        int y = Transformer.requiredInt(state.path("position"), "y");
        row.set(PlayerFrames.POSITION_X, x);
        row.set(PlayerFrames.POSITION_Y, y);
        // The river is x + y = 15000, the blue base below it.
        row.set(PlayerFrames.ENEMY_HALF, "blue".equals(p.side()) ? x + y > 15_000 : x + y < 15_000);
        frames.add(row);
      }
    }
    String lastType = "";
    for (JsonNode event : allFrames.path(allFrames.size() - 1).path("events")) {
      lastType = event.path("type").asText();
    }
    if (!"GAME_END".equals(lastType)) {
      throw new IllegalStateException("The last timeline frame does not end with GAME_END");
    }
  }

  /** The timeline must add up to the totals of the match JSON. */
  private void check(JsonNode riot, boolean hasLevelUps) {
    Map<Integer, int[]> byPlayer = new HashMap<>();
    Map<String, Integer> byTeamAndType = new HashMap<>();
    Integer firstBloodKiller = null;
    for (Row row : events) {
      String type = row.get(GameEvents.EVENT_TYPE);
      if (!"turret_plate".equals(type)) {
        byTeamAndType.merge(row.get(GameEvents.TEAM_ID) + "/" + type, 1, (a, b) -> a + b);
      }
      if ("kill".equals(type)) {
        if (row.get(GameEvents.PLAYER_ID) instanceof Integer killer) {
          byPlayer.computeIfAbsent(killer, k -> new int[3])[0]++;
        }
        byPlayer.computeIfAbsent(row.get(GameEvents.VICTIM_PLAYER_ID), k -> new int[3])[1]++;
        @SuppressWarnings("unchecked")
        List<Integer> assists = row.get(GameEvents.ASSISTING_PLAYER_IDS);
        assists.forEach(id -> byPlayer.computeIfAbsent(id, k -> new int[3])[2]++);
        if (Boolean.TRUE.equals(row.get(GameEvents.FIRST_BLOOD))) {
          firstBloodKiller = row.get(GameEvents.PLAYER_ID);
        }
      }
    }
    // Levels arrive one at a time, 2 up to the final level.
    Map<Integer, Integer> levels = new HashMap<>();
    for (Row row : levelUps) {
      int player = row.get(LevelUps.PLAYER_ID);
      int level = row.get(LevelUps.LEVEL);
      if (level != levels.getOrDefault(player, 1) + 1) {
        mismatch("Player %d levels up to %d after %d".formatted(player, level, levels.get(player)));
      }
      levels.put(player, level);
    }
    Integer riotFirstBlood = null;
    for (JsonNode p : riot.path("participants")) {
      Participant participant = participant(p.path("participantId").asInt(), "participantId");
      int[] counted = byPlayer.getOrDefault(participant.playerId(), new int[3]);
      int[] expected = {
        Transformer.requiredInt(p, "kills"),
        Transformer.requiredInt(p, "deaths"),
        Transformer.requiredInt(p, "assists")
      };
      if (counted[0] != expected[0] || counted[1] != expected[1] || counted[2] != expected[2]) {
        mismatch(
            "Timeline gives participant %d %d/%d/%d, the match JSON says %d/%d/%d"
                .formatted(
                    p.path("participantId").asInt(),
                    counted[0],
                    counted[1],
                    counted[2],
                    expected[0],
                    expected[1],
                    expected[2]));
      }
      int finalLevel = Transformer.requiredInt(p, "champLevel");
      if (!hasLevelUps) {
        checkLastFrame(p, participant.playerId(), finalLevel);
      } else if (levels.getOrDefault(participant.playerId(), 1) != finalLevel) {
        mismatch(
            "Timeline gives participant %d level %d, the match JSON says %d"
                .formatted(
                    p.path("participantId").asInt(),
                    levels.getOrDefault(participant.playerId(), 1),
                    finalLevel));
      }
      if (p.path("firstBloodKill").asBoolean()) {
        riotFirstBlood = participant.playerId();
      }
    }
    if (!Objects.equals(firstBloodKiller, riotFirstBlood)) {
      mismatch(
          "First kill of the timeline is by player %s, the match JSON says %s"
              .formatted(firstBloodKiller, riotFirstBlood));
    }
    for (JsonNode team : riot.path("teams")) {
      int teamId = team(team.path("teamId").asInt());
      OBJECTIVES.forEach((type, objective) -> {
        int expected = team.path("objectives").path(objective).path("kills").asInt(0);
        int counted = byTeamAndType.getOrDefault(teamId + "/" + type, 0);
        if (counted != expected) {
          mismatch(
              "Timeline gives team %d %d %s events, the match JSON says %d"
                  .formatted(team.path("teamId").asInt(), counted, type, expected));
        }
      });
    }
  }

  /**
   * Without the level-ups, the last minute's level and gold still cannot be above the final ones.
   */
  private void checkLastFrame(JsonNode p, int player, int finalLevel) {
    Row last = null;
    for (Row frame : frames) {
      if (frame.get(PlayerFrames.PLAYER_ID) == player) {
        last = frame;
      }
    }
    int finalGold = Transformer.requiredInt(p, "goldEarned");
    if (last != null
        && (last.get(PlayerFrames.LEVEL) > finalLevel
            || last.get(PlayerFrames.TOTAL_GOLD) > finalGold)) {
      mismatch(
          "Timeline gives participant %d level %d and %d gold, the match JSON says %d and %d"
              .formatted(
                  p.path("participantId").asInt(),
                  last.get(PlayerFrames.LEVEL),
                  last.get(PlayerFrames.TOTAL_GOLD),
                  finalLevel,
                  finalGold));
    }
  }

  private Participant participant(int id, String field) {
    Participant p = participants.get(id);
    if (p == null) {
      throw new IllegalStateException("Unknown participant %d in %s".formatted(id, field));
    }
    return p;
  }

  /** The name of a Riot dragon type: "FIRE_DRAGON" is "Infernal". */
  static String dragon(String riotType) {
    return known(DRAGONS, riotType, "dragon type");
  }

  /** killerId of a monster or structure: 1 to 10 is a player, anything else (minions) is null. */
  private Integer playerOrNull(int killer) {
    Participant p = participants.get(killer);
    return p == null ? null : p.playerId();
  }

  private int team(int riotTeamId) {
    Integer id = teamIds.get(riotTeamId);
    if (id == null) {
      throw new IllegalStateException("Unknown Riot team " + riotTeamId);
    }
    return id;
  }

  private int opponent(int teamId) {
    return teamIds.values().stream()
        .filter(id -> id != teamId)
        .findFirst()
        .orElseThrow(() -> new IllegalStateException("No opponent for team " + teamId));
  }

  private static int seconds(JsonNode event) {
    return (int) (event.path("timestamp").asLong() / 1000);
  }

  private static String known(Map<String, String> names, String riotName, String what) {
    String name = names.get(riotName);
    if (name == null) {
      throw new IllegalStateException("Unknown " + what + " '" + riotName + "'");
    }
    return name;
  }
}
