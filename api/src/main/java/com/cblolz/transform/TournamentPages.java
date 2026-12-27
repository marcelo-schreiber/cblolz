package com.cblolz.transform;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * What a Leaguepedia tournament page name says. Pages look like "LTA South/2025 Season/Split 2
 * Playoffs" or "CBLOL/2026 Season/Cup": the league comes before the first slash, and the stage
 * after the season says the competition (a split, the Cup or the promotion) and the split number.
 * Leaguepedia's own Tournaments.SplitNumber is not used: it counts the 2026 Cup as split 1 (so
 * "Split 1" is 2) and says 1 for 2024's Split 2 Playoffs.
 */
final class TournamentPages {

  private static final Pattern PAGE = Pattern.compile("([^/]+)/(\\d{4}) Season/(.+)");
  private static final Pattern SPLIT = Pattern.compile("Split (\\d+)( Playoffs)?");
  // One per season ("Promotion") or, until 2020, one per split ("Split 2 Promotion", "Split 2
  // Promotion and Access").
  private static final Pattern PROMOTION_STAGE =
      Pattern.compile("(?:Split (\\d+) )?Promotion( and Access)?");

  /** games.competition values. */
  static final String SPLIT_COMPETITION = "split";

  static final String CUP = "cup";
  static final String PROMOTION = "promotion";

  private TournamentPages() {}

  /** The league, as games.league shows it: "LTA South", "CBLOL". */
  static String league(String page) {
    return parts(page).group(1).strip();
  }

  /** The season's year: for a promotion, the season it is for. */
  static int year(String page) {
    return Integer.parseInt(parts(page).group(2));
  }

  /** The stage after the season: "Split 2 Playoffs", "Cup", "Promotion". */
  static String stage(String page) {
    return parts(page).group(3).strip();
  }

  /**
   * What games.competition shows: "split" for a split (its playoffs included), "cup" for the Cup
   * and "promotion" for the promotion series. Any other stage stops the build until someone decides
   * how to show it.
   */
  static String competition(String page) {
    String stage = stage(page);
    if (SPLIT.matcher(stage).matches()) {
      return SPLIT_COMPETITION;
    }
    if (PROMOTION_STAGE.matcher(stage).matches()) {
      return PROMOTION;
    }
    if ("Cup".equals(stage)) {
      return CUP;
    }
    throw new IllegalStateException(
        ("Tournament page '%s' is not a split, the Cup or the promotion: decide how"
                + " games.competition and games.split show it")
            .formatted(page));
  }

  /**
   * The split number: "Split 2 Playoffs" is 2. Null for the Cup and the promotion, even a promotion
   * for one split: its games are not games of that split.
   */
  static Integer split(String page) {
    Matcher split = SPLIT.matcher(stage(page));
    if (split.matches()) {
      return Integer.parseInt(split.group(1));
    }
    competition(page);
    return null;
  }

  /**
   * The split a page's placings are about: {@link #split}, and for a promotion held for one split,
   * that split (2019 had two promotions: only this tells who qualified in each). Null for the Cup
   * and a promotion for a whole season.
   */
  static Integer splitOfPlacings(String page) {
    Matcher promotion = PROMOTION_STAGE.matcher(stage(page));
    return promotion.matches() && promotion.group(1) != null
        ? Integer.valueOf(promotion.group(1))
        : split(page);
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

  /** One game, as far as the coverage sentence cares: its page and when it started. */
  record Game(String page, int year, LocalDateTime start) {}

  /**
   * The sentence, in Portuguese, that tells the LLM which tournaments the database holds, e.g.
   * "Torneios no banco: LTA South 2025 (Split 1, Split 2, Split 2 Playoffs e Split 3), 194 jogos."
   * Built from the games themselves, so it is never out of date. Stages come from the page name
   * ("Cup", not "CBLOL Cup 2026") and editions in the order they were played. A promotion is its
   * own entry and says when it was played: under the season it is for alone, "2027" read as a
   * championship that had not happened yet.
   */
  static String coverage(List<Game> games) {
    if (games.isEmpty()) {
      return "Torneios no banco: nenhum.";
    }
    List<Game> sorted = new ArrayList<>(games);
    sorted.sort(Comparator.comparing(Game::start).thenComparing(Game::page));
    Map<String, List<String>> stagesByEdition = new LinkedHashMap<>();
    for (Game game : sorted) {
      boolean promotion = PROMOTION.equals(competition(game.page()));
      String edition = promotion ? promotion(game) : league(game.page()) + " " + game.year();
      String detail = promotion ? "jogada em " + game.start().getYear() : stage(game.page());
      List<String> details = stagesByEdition.computeIfAbsent(edition, k -> new ArrayList<>());
      if (!details.contains(detail)) {
        details.add(detail);
      }
    }
    List<String> editions = new ArrayList<>();
    stagesByEdition.forEach(
        (edition, stages) -> editions.add(edition + " (" + joinPortuguese(stages) + ")"));
    return "Torneios no banco: %s, %d jogos.".formatted(joinPortuguese(editions), games.size());
  }

  /** "promoção para a temporada 2027", "promoção para o Split 2 de 2019". */
  private static String promotion(Game game) {
    Matcher stage = PROMOTION_STAGE.matcher(stage(game.page()));
    return stage.matches() && stage.group(1) != null
        ? "promoção para o Split " + stage.group(1) + " de " + game.year()
        : "promoção para a temporada " + game.year();
  }

  /**
   * The sentence, in Portuguese, that says which tournaments have awards: Leaguepedia has them for
   * some only, so "no row" must not read as "nobody won". Built from the page names, which the
   * configuration lists: Tournaments.Name is free text of a wiki, and this goes into the prompt.
   */
  static String awardsCoverage(Collection<String> pages) {
    if (pages.isEmpty()) {
      return "Há prêmios de: nenhum torneio.";
    }
    return "Há prêmios só de: "
        + pages.stream()
            .sorted(
                Comparator.comparing(TournamentPages::year)
                    .thenComparing(Comparator.naturalOrder()))
            .map(page ->
                CUP.equals(competition(page))
                    ? "%s Cup %d".formatted(league(page), year(page))
                    : "%s %d %s".formatted(league(page), year(page), stage(page)))
            .collect(Collectors.joining(", "))
        + ".";
  }

  /** "a", "a e b", "a, b e c". */
  static String joinPortuguese(List<String> items) {
    if (items.size() <= 1) {
      return String.join("", items);
    }
    return String.join(", ", items.subList(0, items.size() - 1)) + " e " + items.getLast();
  }
}
