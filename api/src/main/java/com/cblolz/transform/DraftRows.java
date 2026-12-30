package com.cblolz.transform;

import com.cblolz.transform.Tables.PicksBans;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;

/**
 * Rows for picks_bans from one Leaguepedia PicksAndBansS7 row. Team1 is the team that bans and
 * picks first: always the blue side until 2025, either one since 2026 (Riot's First Selection rule:
 * a team chooses its side or its place in the draft). Each team's bans and picks are listed in its
 * own order (Team1Ban1..5, Team1Pick1..5); the professional draft order interleaves them. Every
 * pick must be a champion that one of the team's players actually played, and gets that player and
 * their role.
 */
final class DraftRows {

  /** A champion as played in the game, by side and role. */
  record Played(int playerId, int championId) {}

  private record Step(int team, String action, int index) {}

  /** The professional draft: 1-6 bans, 7-12 picks, 13-16 bans, 17-20 picks. */
  private static final List<Step> ORDER =
      List.of(
          new Step(1, "ban", 1),
          new Step(2, "ban", 1),
          new Step(1, "ban", 2),
          new Step(2, "ban", 2),
          new Step(1, "ban", 3),
          new Step(2, "ban", 3),
          new Step(1, "pick", 1),
          new Step(2, "pick", 1),
          new Step(2, "pick", 2),
          new Step(1, "pick", 2),
          new Step(1, "pick", 3),
          new Step(2, "pick", 3),
          new Step(2, "ban", 4),
          new Step(1, "ban", 4),
          new Step(2, "ban", 5),
          new Step(1, "ban", 5),
          new Step(2, "pick", 4),
          new Step(1, "pick", 4),
          new Step(1, "pick", 5),
          new Step(2, "pick", 5));

  /** Riot's turns of the bans of the team that goes first, and of the other. */
  private static final Set<Integer> FIRST_BANS = Set.of(1, 3, 5, 8, 10);

  private static final Set<Integer> SECOND_BANS = Set.of(2, 4, 6, 7, 9);

  private DraftRows() {}

  /**
   * @param draft the PicksAndBansS7 row of the game
   * @param riot the game's match JSON, whose bans say who went first
   * @param teams Leaguepedia names of the blue and the red side in the scoreboard
   * @param teamIds teams.id of blue and red
   * @param championId champion name (any spelling of the letters) to champions.id; throws if
   *     unknown
   * @param championName champions.id to champions.name
   * @param played "side/role" (side 1 or 2) to the champion played there
   */
  static List<Row> rows(
      String gameId,
      Map<String, String> draft,
      JsonNode riot,
      List<String> teams,
      List<Integer> teamIds,
      Function<String, Integer> championId,
      Function<Integer, String> championName,
      Map<String, Played> played) {
    int first = draft.get("Team1").equalsIgnoreCase(teams.get(0)) ? 1 : 2;
    for (int team = 1; team <= 2; team++) {
      String name = teams.get(side(team, first) - 1);
      if (!draft.get("Team" + team).equalsIgnoreCase(name)) {
        throw new IllegalStateException(
            "Draft has Team%d %s, the scoreboard has %s"
                .formatted(team, draft.get("Team" + team), name));
      }
    }
    Integer riotFirst = firstByRiot(riot);
    if (riotFirst != null && riotFirst != first) {
      throw new IllegalStateException(
          "Leaguepedia and Riot disagree on who drafted first: %s or %s"
              .formatted(teams.get(first - 1), teams.get(riotFirst - 1)));
    }
    List<Row> rows = new ArrayList<>();
    for (int i = 0; i < ORDER.size(); i++) {
      Step step = ORDER.get(i);
      String prefix = "Team" + step.team();
      int side = side(step.team(), first);
      String name =
          draft.get(prefix + ("ban".equals(step.action()) ? "Ban" : "Pick") + step.index());
      Integer champion = champion(name, championId);
      String role = null;
      Integer player = null;
      if ("pick".equals(step.action())) {
        Map.Entry<String, Played> actual = playedBy(side, champion, played);
        if (actual == null) {
          throw new IllegalStateException(
              "Draft has %s picking %s, but that is not what was played"
                  .formatted(draft.get(prefix), name));
        }
        role = actual.getKey().substring(actual.getKey().indexOf('/') + 1);
        player = actual.getValue().playerId();
      }
      Row row = PicksBans.TABLE.row();
      row.set(PicksBans.GAME_ID, gameId);
      row.set(PicksBans.DRAFT_ORDER, i + 1);
      row.set(PicksBans.ACTION, step.action());
      row.set(PicksBans.DRAFT_PHASE, i < 12 ? 1 : 2);
      row.set(PicksBans.TEAM_ID, teamIds.get(side - 1));
      row.set(PicksBans.SIDE, side == 1 ? "blue" : "red");
      row.set(PicksBans.CHAMPION_ID, champion);
      row.set(PicksBans.CHAMPION, champion == null ? null : championName.apply(champion));
      row.set(PicksBans.ROLE, role);
      row.set(PicksBans.PLAYER_ID, player);
      rows.add(row);
    }
    return rows;
  }

  /**
   * Who played a side's champion. The champion says it alone: the draft's own role is the lane, and
   * in the lane swaps of 2018 and 2019 that was not the player's role in the scoreboard, which
   * player_game_stats has.
   */
  private static Map.Entry<String, Played> playedBy(
      int side, Integer champion, Map<String, Played> played) {
    for (Map.Entry<String, Played> entry : played.entrySet()) {
      if (entry.getKey().startsWith(side + "/")
          && Objects.equals(entry.getValue().championId(), champion)) {
        return entry;
      }
    }
    return null;
  }

  /** The side (1 blue, 2 red) of the draft's Team1 or Team2, when {@code first} went first. */
  private static int side(int team, int first) {
    return team == 1 ? first : 3 - first;
  }

  /**
   * The side that banned first by Riot's turns, or null when they do not say it: until mid 2025
   * they number each side's bans apart.
   */
  private static Integer firstByRiot(JsonNode riot) {
    Set<Integer> blue = banTurns(riot, 100);
    Set<Integer> red = banTurns(riot, 200);
    if (blue.isEmpty() || red.isEmpty()) {
      return null;
    }
    if (FIRST_BANS.containsAll(blue) && SECOND_BANS.containsAll(red)) {
      return 1;
    }
    return SECOND_BANS.containsAll(blue) && FIRST_BANS.containsAll(red) ? 2 : null;
  }

  private static Set<Integer> banTurns(JsonNode riot, int teamId) {
    Set<Integer> turns = new HashSet<>();
    StatsRows.riotTeam(riot, teamId)
        .path("bans")
        .forEach(ban -> turns.add(ban.path("pickTurn").asInt()));
    return turns;
  }

  /** A missed ban is "None" in Leaguepedia: no champion. An unknown name throws. */
  private static Integer champion(String name, Function<String, Integer> championId) {
    if (name == null || name.isBlank() || "None".equals(name)) {
      return null;
    }
    return championId.apply(name);
  }
}
