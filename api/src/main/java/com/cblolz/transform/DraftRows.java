package com.cblolz.transform;

import com.cblolz.transform.Tables.PicksBans;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;

/**
 * Rows for picks_bans from one Leaguepedia PicksAndBansS7 row. Team1 is the blue side. Each team's
 * bans and picks are listed in its own order (Team1Ban1..5, Team1Pick1..5); the professional draft
 * order interleaves them. Every pick must be a champion that one of the team's players actually
 * played, and gets that player and their role.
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

  private DraftRows() {}

  /**
   * @param draft the PicksAndBansS7 row of the game
   * @param teams Leaguepedia names of Team1 (blue) and Team2 (red) in the scoreboard
   * @param teamIds teams.id of blue and red
   * @param championId champion name (any spelling of the letters) to champions.id; throws if
   *     unknown
   * @param championName champions.id to champions.name
   * @param played "side/role" (side 1 or 2) to the champion played there
   */
  static List<Row> rows(
      String gameId,
      Map<String, String> draft,
      List<String> teams,
      List<Integer> teamIds,
      Function<String, Integer> championId,
      Function<Integer, String> championName,
      Map<String, Played> played) {
    if (!draft.get("Team1").equalsIgnoreCase(teams.get(0))
        && draft.get("Team1").equalsIgnoreCase(teams.get(1))
        && draft.get("Team2").equalsIgnoreCase(teams.get(0))) {
      draft = swapSides(draft);
    }
    for (int team = 1; team <= 2; team++) {
      if (!draft.get("Team" + team).equalsIgnoreCase(teams.get(team - 1))) {
        throw new IllegalStateException(
            "Draft has Team%d %s, the scoreboard has %s"
                .formatted(team, draft.get("Team" + team), teams.get(team - 1)));
      }
    }
    List<Row> rows = new ArrayList<>();
    for (int i = 0; i < ORDER.size(); i++) {
      Step step = ORDER.get(i);
      String prefix = "Team" + step.team();
      String name =
          draft.get(prefix + ("ban".equals(step.action()) ? "Ban" : "Pick") + step.index());
      Integer champion = champion(name, championId);
      String role = null;
      Integer player = null;
      if ("pick".equals(step.action())) {
        Map.Entry<String, Played> actual = playedBy(step.team(), champion, played);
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
      row.set(PicksBans.TEAM_ID, teamIds.get(step.team() - 1));
      row.set(PicksBans.SIDE, step.team() == 1 ? "blue" : "red");
      row.set(PicksBans.CHAMPION_ID, champion);
      row.set(PicksBans.CHAMPION, champion == null ? null : championName.apply(champion));
      row.set(PicksBans.ROLE, role);
      row.set(PicksBans.PLAYER_ID, player);
      rows.add(row);
    }
    return rows;
  }

  /**
   * Who played a team's champion. The champion says it alone: the draft's own role is the lane, and
   * in the lane swaps of 2018 and 2019 that was not the player's role in the scoreboard, which
   * player_game_stats has.
   */
  private static Map.Entry<String, Played> playedBy(
      int team, Integer champion, Map<String, Played> played) {
    for (Map.Entry<String, Played> entry : played.entrySet()) {
      if (entry.getKey().startsWith(team + "/")
          && Objects.equals(entry.getValue().championId(), champion)) {
        return entry;
      }
    }
    return null;
  }

  /**
   * A few drafts list the teams in schedule order instead of blue first (2026 Cup play-in): each
   * team's bans, picks and roles are its own, so swapping every Team1/Team2 field puts blue first.
   * The picks are still checked against what was played.
   */
  static Map<String, String> swapSides(Map<String, String> draft) {
    Map<String, String> swapped = new HashMap<>();
    draft.forEach((key, value) -> {
      String other =
          key.startsWith("Team1")
              ? "Team2" + key.substring(5)
              : key.startsWith("Team2") ? "Team1" + key.substring(5) : key;
      swapped.put(other, value);
    });
    return swapped;
  }

  /** A missed ban is "None" in Leaguepedia: no champion. An unknown name throws. */
  private static Integer champion(String name, Function<String, Integer> championId) {
    if (name == null || name.isBlank() || "None".equals(name)) {
      return null;
    }
    return championId.apply(name);
  }
}
