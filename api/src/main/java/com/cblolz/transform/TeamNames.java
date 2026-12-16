package com.cblolz.transform;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * Finds the team a Leaguepedia table means. Results and awards name a team as the scoreboards do,
 * by its current page or by its short name ("PAIN"), so a name is looked up among the teams that
 * played on the tournament page first.
 */
final class TeamNames {

  /** A team in the database: its id, the name it played under, its page and its short name. */
  record Team(int id, String name, String page, String shortName) {
    Team {
      Objects.requireNonNull(name, "name");
      Objects.requireNonNull(page, "page");
    }
  }

  private final Map<Integer, Team> byId = new HashMap<>();
  private final Map<String, Integer> idByName = new HashMap<>();
  private final Map<String, String> pageByName;

  /**
   * @param teams the teams in the database
   * @param pageByName TeamRedirects: lower-case name to current page
   */
  TeamNames(List<Team> teams, Map<String, String> pageByName) {
    for (Team team : teams) {
      byId.put(team.id(), team);
      idByName.put(lower(team.name()), team.id());
    }
    this.pageByName = Map.copyOf(pageByName);
  }

  /** The current page of a name: its redirect, or the name itself. */
  String page(String name) {
    return pageByName.getOrDefault(lower(name), name);
  }

  /**
   * @param name as the table spells it
   * @param onPage ids of the teams that played on the row's tournament page
   * @return the team's id, or null when the database has no such team
   */
  Integer find(String name, Collection<Integer> onPage) {
    Integer exact = idByName.get(lower(name));
    if (exact != null && onPage.contains(exact)) {
      return exact;
    }
    List<Team> candidates = onPage.stream().sorted().map(byId::get).toList();
    for (Team team : candidates) {
      if (lower(team.page()).equals(lower(page(name)))) {
        return team.id();
      }
    }
    for (Team team : candidates) {
      if (lower(name).equals(lower(team.shortName()))) {
        return team.id();
      }
    }
    return exact;
  }

  private static String lower(String value) {
    return value == null ? "" : value.toLowerCase(Locale.ROOT);
  }
}
