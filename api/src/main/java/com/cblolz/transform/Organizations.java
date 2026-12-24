package com.cblolz.transform;

import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Which club each team page belongs to. Leaguepedia has one team page per name a club played under
 * (Isurus Estral, then Isurus), and its TeamRenames table links them. A rename or rebrand keeps the
 * club; an acquisition is a different club that bought a spot, so it does not link. A verb nobody
 * classified stops the build, so a new kind of change is decided instead of guessed.
 *
 * <p>A club is named after the page that played most recently, among the pages in the data, so the
 * name the answer gives is the one fans know today. {@code transform.organizations} overrides any
 * of this per team, and may name teams a snapshot does not hold.
 */
final class Organizations {

  private static final Logger log = LoggerFactory.getLogger(Organizations.class);

  static final Set<String> SAME_CLUB = Set.of("rename", "rebrand");
  // "acuire" is how Leaguepedia spells one of them (Hurricane Gaming to Dewish Team, 2022).
  static final Set<String> OTHER_CLUB = Set.of("acquire", "acuire");

  /** A team page in the data: its display name, its page and when it last played. */
  record Team(String name, String page, LocalDateTime lastPlayed) {
    Team {
      Objects.requireNonNull(name, "name");
      Objects.requireNonNull(page, "page");
    }
  }

  private Organizations() {}

  /**
   * The clubs of teams that played no game in the data (a player's earlier teams). Such a team
   * belongs to a club in the data when renames link them; otherwise it goes by its current page.
   * These names never name a club in the data.
   *
   * @param teams the team pages in the data
   * @param organizations what {@link #resolve} gave for them
   * @param others team name to its current page
   * @return each of the other names to its organization
   */
  static Map<String, String> others(
      List<Team> teams,
      Map<String, String> organizations,
      List<Map<String, String>> renames,
      Map<String, String> others) {
    Map<String, String> parent = linked(teams, renames);
    Map<String, String> byClub = new HashMap<>();
    for (Team team : teams) {
      byClub.putIfAbsent(find(parent, team.name()), organizations.get(team.name()));
    }
    Map<String, String> result = new HashMap<>();
    others.forEach((name, page) -> {
      String club = byClub.get(find(parent, name));
      if (club == null) {
        club = byClub.get(find(parent, page));
      }
      result.put(name, club == null ? page : club);
    });
    return result;
  }

  /**
   * @param teams the team pages in the data
   * @param renames TeamRenames rows (OriginalName, NewName, Verb)
   * @param overrides team name to organization, applied last
   * @return each team's display name to its organization
   */
  static Map<String, String> resolve(
      List<Team> teams,
      List<Map<String, String>> renames,
      List<TransformProperties.Organization> overrides) {
    Map<String, String> parent = linked(teams, renames);

    Map<String, Team> newestByClub = new HashMap<>();
    Comparator<Team> newest =
        Comparator.comparing(
                Team::lastPlayed, Comparator.nullsFirst(Comparator.<LocalDateTime>naturalOrder()))
            .thenComparing(Team::name);
    for (Team team : teams) {
      newestByClub.merge(
          find(parent, team.name()), team, (a, b) -> newest.compare(a, b) >= 0 ? a : b);
    }

    Map<String, String> organization = new LinkedHashMap<>();
    for (Team team : teams) {
      organization.put(team.name(), newestByClub.get(find(parent, team.name())).name());
    }
    Map<String, String> byLowerName = new HashMap<>();
    organization.keySet().forEach(name -> byLowerName.put(lower(name), name));
    for (TransformProperties.Organization override : overrides) {
      String name = byLowerName.get(lower(override.team()));
      if (name == null) {
        // The configuration covers every season; an older Release or a sample holds fewer teams.
        log.info("transform.organizations: {} is not in this snapshot", override.team());
        continue;
      }
      organization.put(name, override.organization());
    }
    return organization;
  }

  /** Names that are one club: each team with its page, and every rename or rebrand. */
  private static Map<String, String> linked(List<Team> teams, List<Map<String, String>> renames) {
    Map<String, String> parent = new HashMap<>();
    for (Team team : teams) {
      union(parent, team.name(), team.page());
    }
    for (Map<String, String> rename : renames) {
      String verb = lower(rename.get("Verb")).strip();
      if (SAME_CLUB.contains(verb)) {
        union(parent, rename.get("OriginalName"), rename.get("NewName"));
      } else if (!OTHER_CLUB.contains(verb)) {
        throw new IllegalStateException(
            "TeamRenames verb '%s' (%s -> %s) is not classified: add it to Organizations"
                .formatted(rename.get("Verb"), rename.get("OriginalName"), rename.get("NewName")));
      }
    }
    return parent;
  }

  private static void union(Map<String, String> parent, String a, String b) {
    if (a == null || a.isBlank() || b == null || b.isBlank()) {
      return;
    }
    String rootA = find(parent, a);
    String rootB = find(parent, b);
    if (!rootA.equals(rootB)) {
      parent.put(rootA, rootB);
    }
  }

  private static String find(Map<String, String> parent, String name) {
    String key = lower(name);
    String root = key;
    while (parent.containsKey(root)) {
      root = parent.get(root);
    }
    // Path compression keeps chains short when many pages share a club.
    while (!key.equals(root)) {
      String next = parent.get(key);
      parent.put(key, root);
      key = next;
    }
    return root;
  }

  private static String lower(String value) {
    return value == null ? "" : value.toLowerCase(Locale.ROOT);
  }
}
