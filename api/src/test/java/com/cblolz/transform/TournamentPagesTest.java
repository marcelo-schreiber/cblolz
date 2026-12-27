package com.cblolz.transform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;

class TournamentPagesTest {

  /** From the page names, not from Tournaments.Name, which anyone writes (SC-004). */
  @Test
  void theAwardsSentenceComesFromThePageNames() {
    assertThat(
            TournamentPages.awardsCoverage(
                List.of(
                    "CBLOL/2026 Season/Cup",
                    "CBLOL/2026 Season/Split 1 Playoffs",
                    "LTA South/2025 Season/Split 2")))
        .isEqualTo(
            "Há prêmios só de: LTA South 2025 Split 2, CBLOL Cup 2026, CBLOL 2026 Split 1 Playoffs.");
    assertThat(TournamentPages.awardsCoverage(List.of()))
        .isEqualTo("Há prêmios de: nenhum torneio.");
  }

  @Test
  void leagueIsWhatComesBeforeTheSeason() {
    assertThat(TournamentPages.league("LTA South/2025 Season/Split 2 Playoffs"))
        .isEqualTo("LTA South");
    assertThat(TournamentPages.league("CBLOL/2026 Season/Split 1")).isEqualTo("CBLOL");
  }

  @Test
  void splitComesFromThePageNotFromSplitNumber() {
    assertThat(TournamentPages.split("LTA South/2025 Season/Split 2 Playoffs")).isEqualTo(2);
    // Leaguepedia's SplitNumber says 2 here (the Cup is 1).
    assertThat(TournamentPages.split("CBLOL/2026 Season/Split 1")).isEqualTo(1);
    // And 1 here.
    assertThat(TournamentPages.split("CBLOL/2024 Season/Split 2 Playoffs")).isEqualTo(2);
  }

  @Test
  void theCupAndThePromotionAreCompetitionsWithoutASplit() {
    assertThat(TournamentPages.competition("CBLOL/2026 Season/Split 1 Playoffs"))
        .isEqualTo("split");
    assertThat(TournamentPages.competition("CBLOL/2026 Season/Cup")).isEqualTo("cup");
    assertThat(TournamentPages.split("CBLOL/2026 Season/Cup")).isNull();
    // Played in 2025, for a spot in the 2026 season.
    assertThat(TournamentPages.competition("LTA South/2026 Season/Promotion"))
        .isEqualTo("promotion");
    assertThat(TournamentPages.split("CBLOL/2027 Season/Promotion")).isNull();
    assertThat(TournamentPages.splitOfPlacings("CBLOL/2027 Season/Promotion")).isNull();
    assertThat(TournamentPages.splitOfPlacings("CBLOL/2026 Season/Split 1 Playoffs")).isEqualTo(1);
  }

  @Test
  void aPromotionForOneSplitIsNotThatSplit() {
    for (String stage : List.of("Split 2 Promotion", "Split 2 Promotion and Access")) {
      String page = "CBLOL/2018 Season/" + stage;
      assertThat(TournamentPages.competition(page)).isEqualTo("promotion");
      assertThat(TournamentPages.split(page)).isNull();
      assertThat(TournamentPages.splitOfPlacings(page)).isEqualTo(2);
      assertThat(TournamentPages.coverage(List.of(game(page, 2018, 1))))
          .isEqualTo(
              "Torneios no banco: promoção para o Split 2 de 2018 (jogada em 2024), 1 jogos.");
    }
  }

  @Test
  void otherStagesOrShapesStopTheBuild() {
    assertThatThrownBy(() -> TournamentPages.split("CBLOL/2016 Season/Regional Finals"))
        .hasMessageContaining("CBLOL/2016 Season/Regional Finals")
        .hasMessageContaining("games.competition");
    assertThatThrownBy(() -> TournamentPages.competition("CBLOL/2026 Season/Showmatch"))
        .hasMessageContaining("not a split, the Cup or the promotion");
    assertThatThrownBy(() -> TournamentPages.league("Riot Season 3 Brazilian Championship"))
        .hasMessageContaining("Unexpected tournament page");
  }

  @Test
  void coverageListsEachEditionsStagesInPlayOrder() {
    List<TournamentPages.Game> games =
        List.of(
            game("LTA South/2025 Season/Split 2 Playoffs", 2025, 6),
            game("LTA South/2025 Season/Split 1", 2025, 1),
            game("LTA South/2025 Season/Split 2", 2025, 4),
            game("LTA South/2025 Season/Split 1", 2025, 2),
            game("CBLOL/2024 Season/Split 1", 2024, 0),
            // Played before the season it is for, so it comes before the CBLOL 2026 Cup.
            game("LTA South/2026 Season/Promotion", 2026, 9),
            game("CBLOL/2026 Season/Cup", 2026, 12));

    assertThat(TournamentPages.coverage(games))
        .isEqualTo(
            "Torneios no banco: CBLOL 2024 (Split 1), LTA South 2025 (Split 1, Split 2 e"
                + " Split 2 Playoffs), promoção para a temporada 2026 (jogada em 2024) e CBLOL 2026"
                + " (Cup), 7 jogos.");
  }

  @Test
  void coverageOfNothingSaysSo() {
    assertThat(TournamentPages.coverage(List.of())).isEqualTo("Torneios no banco: nenhum.");
  }

  private static TournamentPages.Game game(String page, int year, int month) {
    return new TournamentPages.Game(
        page, year, LocalDateTime.of(2024 + month / 12, 1 + month % 12, 1, 17, 0));
  }
}
