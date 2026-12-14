package com.cblolz.transform;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What a Leaguepedia tournament page name says. Pages look like "LTA South/2025 Season/Split 2
 * Playoffs" or "CBLOL/2026 Season/Split 1": the league comes before the first slash and the split
 * number from the stage after the season. Leaguepedia's own Tournaments.SplitNumber is not used: it
 * counts the 2026 Cup as split 1 (so "Split 1" is 2) and says 1 for 2024's Split 2 Playoffs.
 */
final class TournamentPages {

  private static final Pattern PAGE = Pattern.compile("([^/]+)/\\d{4} Season/(.+)");
  private static final Pattern SPLIT = Pattern.compile("Split (\\d+)\\b.*");

  private TournamentPages() {}

  /** The league, as games.league shows it: "LTA South", "CBLOL". */
  static String league(String page) {
    return parts(page).group(1).strip();
  }

  /** The split number: "Split 2 Playoffs" is 2. A page without one stops the build. */
  static int split(String page) {
    Matcher split = SPLIT.matcher(parts(page).group(2).strip());
    if (!split.matches()) {
      throw new IllegalStateException(
          "Tournament page '%s' names no split: decide how games.split shows it".formatted(page));
    }
    return Integer.parseInt(split.group(1));
  }

  private static Matcher parts(String page) {
    Matcher matcher = PAGE.matcher(page == null ? "" : page);
    if (!matcher.matches()) {
      throw new IllegalStateException(
          "Unexpected tournament page '%s': expected '<league>/<year> Season/<stage>'"
              .formatted(page));
    }
    return matcher;
  }

  /** One game, as far as the coverage sentence cares. */
  record Game(String league, int year, String tournament, LocalDateTime start) {}

  /**
   * The sentence, in Portuguese, that tells the LLM which tournaments the database holds, e.g.
   * "Torneios no banco: LTA South 2025 (Split 1, Split 2, Split 2 Playoffs e Split 3), 194 jogos."
   * Built from the games themselves, so it is never out of date.
   */
  static String coverage(List<Game> games) {
    if (games.isEmpty()) {
      return "Torneios no banco: nenhum.";
    }
    List<Game> sorted = new ArrayList<>(games);
    sorted.sort(java.util.Comparator.comparing(Game::start).thenComparing(Game::tournament));
    Map<String, List<String>> stagesByEdition = new LinkedHashMap<>();
    for (Game game : sorted) {
      String edition = game.league() + " " + game.year();
      String stage =
          game.tournament().startsWith(edition + " ")
              ? game.tournament().substring(edition.length() + 1)
              : game.tournament();
      List<String> stages = stagesByEdition.computeIfAbsent(edition, k -> new ArrayList<>());
      if (!stages.contains(stage)) {
        stages.add(stage);
      }
    }
    List<String> editions = new ArrayList<>();
    stagesByEdition.forEach(
        (edition, stages) -> editions.add(edition + " (" + joinPortuguese(stages) + ")"));
    return "Torneios no banco: %s, %d jogos.".formatted(joinPortuguese(editions), games.size());
  }

  /** "a", "a e b", "a, b e c". */
  static String joinPortuguese(List<String> items) {
    if (items.size() <= 1) {
      return String.join("", items);
    }
    return String.join(", ", items.subList(0, items.size() - 1)) + " e " + items.getLast();
  }
}
