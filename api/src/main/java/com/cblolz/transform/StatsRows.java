package com.cblolz.transform;

import static com.cblolz.transform.Values.blankToNull;
import static com.cblolz.transform.Values.intOrNull;
import static com.cblolz.transform.Values.optionalInt;
import static com.cblolz.transform.Values.requiredBoolean;
import static com.cblolz.transform.Values.requiredInt;
import static com.cblolz.transform.Values.role;

import com.cblolz.transform.Tables.Champions;
import com.cblolz.transform.Tables.PlayerGameStats;
import com.cblolz.transform.Tables.SpellCasts;
import com.cblolz.transform.Tables.TeamGameStats;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Consumer;

/** One game's end-of-game rows: team stats, player stats and spell casts. */
final class StatsRows {

  /** Dragon souls came with the 2020 preseason; before it, a fourth dragon gave no soul. */
  private static final String FIRST_SOUL_VERSION = "9.23";

  private static final String FIRST_VOID_GRUB_VERSION = "14.1";
  private static final String FIRST_ATAKHAN_VERSION = "15.1";

  private final DataDragon dataDragon;
  private final Map<String, Integer> playerIdByLink;
  private final Consumer<String> warn;

  StatsRows(DataDragon dataDragon, Map<String, Integer> playerIdByLink, Consumer<String> warn) {
    this.dataDragon = dataDragon;
    this.playerIdByLink = playerIdByLink;
    this.warn = warn;
  }

  Row teamRow(
      String gameId, JsonNode riot, int riotTeamId, int team, int opponent, Dragons dragons) {
    JsonNode objectives = riotTeam(riot, riotTeamId).path("objectives");
    int deaths = 0;
    int assists = 0;
    int gold = 0;
    for (JsonNode participant : riot.path("participants")) {
      if (participant.path("teamId").asInt() == riotTeamId) {
        deaths += requiredInt(participant, "deaths");
        assists += requiredInt(participant, "assists");
        gold += requiredInt(participant, "goldEarned");
      }
    }
    int elemental = dragons.elemental.getOrDefault(riotTeamId, 0);
    int elder = dragons.elder.getOrDefault(riotTeamId, 0);
    if (elemental + elder != objectives.path("dragon").path("kills").asInt()) {
      warn.accept(
          "Game %s team %d: timeline has %d dragons, Riot objectives say %d"
              .formatted(
                  gameId,
                  riotTeamId,
                  elemental + elder,
                  objectives.path("dragon").path("kills").asInt()));
    }
    Row row = TeamGameStats.TABLE.row();
    row.set(TeamGameStats.GAME_ID, gameId);
    row.set(TeamGameStats.TEAM_ID, team);
    row.set(TeamGameStats.OPPONENT_TEAM_ID, opponent);
    row.set(TeamGameStats.SIDE, riotTeamId == 100 ? "blue" : "red");
    row.set(TeamGameStats.WIN, riotTeam(riot, riotTeamId).path("win").asBoolean());
    row.set(TeamGameStats.KILLS, objectives.path("champion").path("kills").asInt());
    row.set(TeamGameStats.DEATHS, deaths);
    row.set(TeamGameStats.ASSISTS, assists);
    row.set(TeamGameStats.GOLD, gold);
    row.set(TeamGameStats.TOWERS, objectives.path("tower").path("kills").asInt());
    row.set(TeamGameStats.INHIBITORS, objectives.path("inhibitor").path("kills").asInt());
    row.set(TeamGameStats.DRAGONS, elemental);
    row.set(TeamGameStats.ELDER_DRAGONS, elder);
    row.set(TeamGameStats.DRAGON_SOUL, dragons.soulTeam == riotTeamId ? dragons.soulName : null);
    row.set(TeamGameStats.BARONS, objectives.path("baron").path("kills").asInt());
    row.set(TeamGameStats.RIFT_HERALDS, objectives.path("riftHerald").path("kills").asInt());
    // NULL before the objective existed: a 0 would answer "none" about a game without it. After
    // that, absent means none (some games of 15.2 have no Atakhan).
    String version = riot.path("gameVersion").asText();
    row.set(
        TeamGameStats.VOID_GRUBS,
        RawSnapshot.VERSION_ORDER.compare(version, FIRST_VOID_GRUB_VERSION) < 0
            ? null
            : objectives.path("horde").path("kills").asInt());
    row.set(
        TeamGameStats.ATAKHANS,
        RawSnapshot.VERSION_ORDER.compare(version, FIRST_ATAKHAN_VERSION) < 0
            ? null
            : objectives.path("atakhan").path("kills").asInt());
    row.set(TeamGameStats.FIRST_BLOOD, objectives.path("champion").path("first").asBoolean());
    row.set(TeamGameStats.FIRST_TOWER, objectives.path("tower").path("first").asBoolean());
    row.set(TeamGameStats.FIRST_DRAGON, objectives.path("dragon").path("first").asBoolean());
    row.set(TeamGameStats.FIRST_BARON, objectives.path("baron").path("first").asBoolean());
    row.set(TeamGameStats.FIRST_INHIBITOR, objectives.path("inhibitor").path("first").asBoolean());
    return row;
  }

  /**
   * The Riot participant of a scoreboard line: the one on that side with that champion. Riot lists
   * a team from top to support, except in a few games (5 of 2019 and 2020).
   */
  JsonNode participantOf(Map<String, String> player, JsonNode participants) {
    int riotTeam = Integer.parseInt(player.get("Side")) * 100;
    Integer champion = dataDragon.championId(player.get("Champion"));
    List<String> team = new ArrayList<>();
    for (JsonNode participant : participants) {
      if (participant.path("teamId").asInt() == riotTeam) {
        int id = requiredInt(participant, "championId");
        if (champion.equals(id)) {
          return participant;
        }
        Row other = dataDragon.champions.get(id);
        team.add(other == null ? "champion " + id : other.get(Champions.NAME));
      }
    }
    throw new IllegalStateException(
        "Leaguepedia has %s with %s (%s), but Riot has that team with %s"
            .formatted(player.get("Link"), player.get("Champion"), player.get("Role"), team));
  }

  Row playerRow(
      String gameId,
      Map<String, String> player,
      JsonNode participants,
      JsonNode p,
      int team,
      int opponent) {
    int championId = requiredInt(p, "championId");
    Row champion = dataDragon.champions.get(championId);
    if (champion == null) {
      throw new IllegalStateException("Unknown champion id " + championId);
    }
    String championName = champion.get(Champions.NAME);
    JsonNode challenges = p.path("challenges");
    JsonNode styles = p.path("perks").path("styles");
    List<Integer> inventory = new ArrayList<>();
    for (int slot = 0; slot <= 5; slot++) {
      int item = requiredInt(p, "item" + slot);
      if (item != 0) {
        inventory.add(item);
      }
    }
    Row row = PlayerGameStats.TABLE.row();
    row.set(PlayerGameStats.GAME_ID, gameId);
    row.set(PlayerGameStats.PLAYER_ID, playerIdByLink.get(player.get("Link")));
    row.set(PlayerGameStats.TEAM_ID, team);
    row.set(PlayerGameStats.OPPONENT_TEAM_ID, opponent);
    row.set(PlayerGameStats.ROLE, role(player.get("Role")));
    row.set(PlayerGameStats.SIDE, "1".equals(player.get("Side")) ? "blue" : "red");
    row.set(PlayerGameStats.WIN, p.path("win").asBoolean());
    row.set(PlayerGameStats.CHAMPION_ID, championId);
    row.set(PlayerGameStats.CHAMPION, championName);
    row.set(PlayerGameStats.KILLS, requiredInt(p, "kills"));
    row.set(PlayerGameStats.DEATHS, requiredInt(p, "deaths"));
    row.set(PlayerGameStats.ASSISTS, requiredInt(p, "assists"));
    row.set(PlayerGameStats.GOLD, requiredInt(p, "goldEarned"));
    row.set(PlayerGameStats.GOLD_SPENT, requiredInt(p, "goldSpent"));
    row.set(
        PlayerGameStats.CS,
        requiredInt(p, "totalMinionsKilled") + requiredInt(p, "neutralMinionsKilled"));
    row.set(PlayerGameStats.JUNGLE_CS, requiredInt(p, "neutralMinionsKilled"));
    row.set(PlayerGameStats.CHAMPION_LEVEL, requiredInt(p, "champLevel"));
    row.set(PlayerGameStats.DAMAGE_TO_CHAMPIONS, requiredInt(p, "totalDamageDealtToChampions"));
    row.set(
        PlayerGameStats.PHYSICAL_DAMAGE_TO_CHAMPIONS,
        requiredInt(p, "physicalDamageDealtToChampions"));
    row.set(
        PlayerGameStats.MAGIC_DAMAGE_TO_CHAMPIONS, requiredInt(p, "magicDamageDealtToChampions"));
    row.set(PlayerGameStats.TRUE_DAMAGE_TO_CHAMPIONS, requiredInt(p, "trueDamageDealtToChampions"));
    row.set(PlayerGameStats.TOTAL_DAMAGE, requiredInt(p, "totalDamageDealt"));
    row.set(PlayerGameStats.DAMAGE_TAKEN, requiredInt(p, "totalDamageTaken"));
    row.set(PlayerGameStats.DAMAGE_MITIGATED, requiredInt(p, "damageSelfMitigated"));
    row.set(PlayerGameStats.DAMAGE_TO_TOWERS, requiredInt(p, "damageDealtToTurrets"));
    row.set(PlayerGameStats.DAMAGE_TO_OBJECTIVES, requiredInt(p, "damageDealtToObjectives"));
    row.set(PlayerGameStats.HEALING, requiredInt(p, "totalHeal"));
    row.set(PlayerGameStats.ALLY_HEALING, intOrNull(p, "totalHealsOnTeammates"));
    row.set(PlayerGameStats.ALLY_SHIELDING, intOrNull(p, "totalDamageShieldedOnTeammates"));
    row.set(PlayerGameStats.CC_TIME_SECONDS, requiredInt(p, "timeCCingOthers"));
    row.set(PlayerGameStats.VISION_SCORE, requiredInt(p, "visionScore"));
    row.set(PlayerGameStats.WARDS_PLACED, requiredInt(p, "wardsPlaced"));
    row.set(PlayerGameStats.WARDS_KILLED, requiredInt(p, "wardsKilled"));
    row.set(PlayerGameStats.CONTROL_WARDS_BOUGHT, requiredInt(p, "visionWardsBoughtInGame"));
    row.set(PlayerGameStats.DOUBLE_KILLS, requiredInt(p, "doubleKills"));
    row.set(PlayerGameStats.TRIPLE_KILLS, requiredInt(p, "tripleKills"));
    row.set(PlayerGameStats.QUADRA_KILLS, requiredInt(p, "quadraKills"));
    row.set(PlayerGameStats.PENTA_KILLS, requiredInt(p, "pentaKills"));
    row.set(PlayerGameStats.LARGEST_KILLING_SPREE, requiredInt(p, "largestKillingSpree"));
    row.set(PlayerGameStats.SOLO_KILLS, optionalInt(challenges, "soloKills"));
    row.set(PlayerGameStats.FIRST_BLOOD_KILL, requiredBoolean(p, "firstBloodKill"));
    row.set(PlayerGameStats.FIRST_BLOOD_ASSIST, requiredBoolean(p, "firstBloodAssist"));
    row.set(PlayerGameStats.FIRST_TOWER_KILL, requiredBoolean(p, "firstTowerKill"));
    row.set(PlayerGameStats.FIRST_TOWER_ASSIST, requiredBoolean(p, "firstTowerAssist"));
    row.set(PlayerGameStats.TURRET_KILLS, requiredInt(p, "turretKills"));
    row.set(PlayerGameStats.TURRET_PLATES, optionalInt(challenges, "turretPlatesTaken"));
    row.set(PlayerGameStats.OBJECTIVES_STOLEN, intOrNull(p, "objectivesStolen"));
    row.set(PlayerGameStats.KILL_PARTICIPATION, killParticipation(p, participants));
    row.set(
        PlayerGameStats.MAX_CS_ADVANTAGE, optionalInt(challenges, "maxCsAdvantageOnLaneOpponent"));
    row.set(PlayerGameStats.TIME_DEAD_SECONDS, intOrNull(p, "totalTimeSpentDead"));
    row.set(PlayerGameStats.ITEMS, inventory);
    int trinket = requiredInt(p, "item6");
    row.set(PlayerGameStats.TRINKET, trinket == 0 ? null : trinket);
    row.set(
        PlayerGameStats.KEYSTONE,
        dataDragon.runes.get(styles.path(0).path("selections").path(0).path("perk").asInt()));
    row.set(PlayerGameStats.RUNE_TREE, dataDragon.runes.get(styles.path(0).path("style").asInt()));
    row.set(
        PlayerGameStats.SECONDARY_RUNE_TREE,
        dataDragon.runes.get(styles.path(1).path("style").asInt()));
    String spells = blankToNull(player.get("SummonerSpells"));
    row.set(
        PlayerGameStats.SUMMONER_SPELLS,
        spells == null
            ? null
            : Arrays.stream(spells.split(",")).map(spell -> spell.strip()).toList());
    return row;
  }

  /**
   * The player's kills and assists over the team's kills. Riot's own challenges.killParticipation
   * is missing before patch 12.3 and wrong from 12.3 to 12.14 (it divides by the opponents' kills,
   * up to 2.0); everywhere else it is this number.
   */
  private static double killParticipation(JsonNode player, JsonNode participants) {
    int teamKills = 0;
    for (JsonNode other : participants) {
      if (other.path("teamId").asInt() == player.path("teamId").asInt()) {
        teamKills += requiredInt(other, "kills");
      }
    }
    int own = requiredInt(player, "kills") + requiredInt(player, "assists");
    return teamKills == 0 ? 0 : (double) own / teamKills;
  }

  /**
   * Six rows per player: casts of Q, W, E and R, then of each summoner spell, named as Data Dragon
   * names it. The names must be the scoreboard's summoner_spells. No rows when Riot does not say
   * the casts ({@link MatchV4}); the names are still checked.
   */
  List<Row> spellCastRows(String gameId, JsonNode p, Row stats) {
    Map<String, Integer> casts = new LinkedHashMap<>();
    List<String> abilities = List.of("Q", "W", "E", "R");
    boolean known = true;
    for (int slot = 1; slot <= 4; slot++) {
      Integer count = intOrNull(p, "spell" + slot + "Casts");
      known &= count != null;
      casts.put(abilities.get(slot - 1), count);
    }
    for (int slot = 1; slot <= 2; slot++) {
      int key = requiredInt(p, "spell" + slot + "Id");
      String name = dataDragon.summonerSpells.get(key);
      if (name == null) {
        throw new IllegalStateException("Unknown summoner spell " + key);
      }
      Integer count = intOrNull(p, "summoner" + slot + "Casts");
      known &= count != null;
      casts.merge(name, count == null ? 0 : count, (a, b) -> a + b);
    }
    List<String> scoreboard = stats.get(PlayerGameStats.SUMMONER_SPELLS);
    Set<String> riot = new TreeSet<>(casts.keySet());
    riot.removeAll(abilities);
    if (scoreboard != null && !riot.equals(new TreeSet<>(scoreboard))) {
      throw new IllegalStateException(
          "Riot gives summoner spells %s, the scoreboard %s".formatted(riot, scoreboard));
    }
    if (!known) {
      return List.of();
    }
    List<Row> rows = new ArrayList<>();
    casts.forEach((spell, count) -> {
      Row row = SpellCasts.TABLE.row();
      row.set(SpellCasts.GAME_ID, gameId);
      row.set(SpellCasts.PLAYER_ID, stats.get(PlayerGameStats.PLAYER_ID));
      row.set(SpellCasts.TEAM_ID, stats.get(PlayerGameStats.TEAM_ID));
      row.set(SpellCasts.SPELL, spell);
      row.set(SpellCasts.CASTS, count);
      rows.add(row);
    });
    return rows;
  }

  static JsonNode riotTeam(JsonNode riot, int teamId) {
    for (JsonNode team : riot.path("teams")) {
      if (team.path("teamId").asInt() == teamId) {
        return team;
      }
    }
    throw new IllegalStateException("Riot JSON has no team " + teamId);
  }

  /** Dragon kills from the timeline, split into elemental and Elder, plus who got the soul. */
  record Dragons(
      Map<Integer, Integer> elemental, Map<Integer, Integer> elder, int soulTeam, String soulName) {

    /**
     * The soul goes to the first team with four elemental dragons, of that dragon's type: from the
     * third dragon on they are all of one type. DRAGON_SOUL_GIVEN always agrees when it is there
     * (581 games; 11 games of 2022 to 2026 lack it), and its teamId is usually 0.
     */
    static Dragons from(JsonNode timeline, String gameVersion) {
      Map<Integer, Integer> elemental = new HashMap<>();
      Map<Integer, Integer> elder = new HashMap<>();
      boolean soulsExist = RawSnapshot.VERSION_ORDER.compare(gameVersion, FIRST_SOUL_VERSION) >= 0;
      int soulTeam = 0;
      String soulName = null;
      for (JsonNode frame : timeline.path("frames")) {
        for (JsonNode event : frame.path("events")) {
          if ("ELITE_MONSTER_KILL".equals(event.path("type").asText())
              && "DRAGON".equals(event.path("monsterType").asText())) {
            int team = event.path("killerTeamId").asInt();
            String type = event.path("monsterSubType").asText();
            if ("ELDER_DRAGON".equals(type)) {
              elder.merge(team, 1, (a, b) -> a + b);
            } else if (elemental.merge(team, 1, (a, b) -> a + b) == 4
                && soulTeam == 0
                && soulsExist) {
              soulTeam = team;
              soulName = TimelineRows.dragon(type);
            }
          }
        }
      }
      return new Dragons(elemental, elder, soulTeam, soulName);
    }
  }
}
