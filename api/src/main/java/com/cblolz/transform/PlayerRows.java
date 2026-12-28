package com.cblolz.transform;

import static com.cblolz.transform.Values.blankToNull;
import static com.cblolz.transform.Values.lower;
import static com.cblolz.transform.Values.role;
import static com.cblolz.transform.Values.unescapeHtml;

import com.cblolz.transform.Tables.Players;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

/** The {@code players} rows: one per Leaguepedia page, whatever the nickname at the time. */
final class PlayerRows {

  final List<Row> rows = new ArrayList<>();
  final Map<String, Integer> idByLink = new HashMap<>();
  final Map<String, HistoryRows.Player> byName = new HashMap<>();

  PlayerRows(RawSnapshot raw, Consumer<String> warn) {
    Map<String, Map<String, String>> infoByName = new HashMap<>();
    for (Map<String, String> row : raw.cargo("players")) {
      infoByName.putIfAbsent(lower(row.get("AllName")), row);
    }
    List<Map<String, String>> scoreboard = raw.cargo("scoreboard_players");
    // A player who renamed mid-season has two Links but one page: one row per page.
    Map<String, String> pageByLink = new LinkedHashMap<>();
    Map<String, Map<String, Long>> rolesByPage = new HashMap<>();
    for (Map<String, String> row : scoreboard) {
      Map<String, String> info = infoByName.get(lower(row.get("Link")));
      String page = info != null ? info.get("OverviewPage") : row.get("Link");
      pageByLink.put(row.get("Link"), page);
      rolesByPage
          .computeIfAbsent(page, p -> new HashMap<>())
          .merge(role(row.get("Role")), 1L, (a, b) -> a + b);
    }
    Map<String, Map<String, String>> infoByPage = new HashMap<>();
    pageByLink.forEach((link, page) -> infoByPage.putIfAbsent(page, infoByName.get(lower(link))));
    List<String> pages =
        infoByPage.keySet().stream().sorted(Comparator.comparing(Values::lower)).toList();
    Map<String, Integer> idByPage = new HashMap<>();
    int id = 1;
    for (String page : pages) {
      Map<String, String> info = infoByPage.get(page);
      if (info == null) {
        warn.accept("No Leaguepedia infobox for player " + page);
      }
      Row player = Players.TABLE.row();
      player.set(Players.ID, id);
      player.set(
          Players.NICKNAME, info != null && !info.get("ID").isBlank() ? info.get("ID") : page);
      player.set(
          Players.REAL_NAME, info == null ? null : blankToNull(unescapeHtml(info.get("Name"))));
      player.set(Players.COUNTRY, info == null ? null : blankToNull(info.get("Country")));
      String birth = info == null ? null : blankToNull(info.get("Birthdate"));
      player.set(Players.BIRTH_DATE, birth == null ? null : LocalDate.parse(birth));
      player.set(
          Players.MAIN_ROLE,
          rolesByPage.get(page).entrySet().stream()
              .max(
                  Map.Entry.<String, Long>comparingByValue()
                      .thenComparing(Map.Entry.comparingByKey()))
              .orElseThrow()
              .getKey());
      player.set(Players.LEAGUEPEDIA_PAGE, page);
      String retired = info == null ? null : blankToNull(info.get("IsRetired"));
      player.set(Players.RETIRED, retired == null ? null : "1".equals(retired));
      rows.add(player);
      byName.put(lower(page), new HistoryRows.Player(id, player.get(Players.NICKNAME)));
      idByPage.put(page, id++);
    }
    pageByLink.forEach((link, page) -> idByLink.put(link, idByPage.get(page)));
    pageByLink.forEach((link, page) -> byName.putIfAbsent(lower(link), byName.get(lower(page))));
  }
}
