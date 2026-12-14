package com.cblolz.transform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;

class TournamentPagesTest {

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
  void pagesWithoutASplitOrInAnotherShapeStopTheBuild() {
    assertThatThrownBy(() -> TournamentPages.split("CBLOL/2026 Season/Cup"))
        .hasMessageContaining("CBLOL/2026 Season/Cup");
    assertThatThrownBy(() -> TournamentPages.split("CBLOL/2027 Season/Promotion"))
        .hasMessageContaining("names no split");
    assertThatThrownBy(() -> TournamentPages.league("Riot Season 3 Brazilian Championship"))
        .hasMessageContaining("Unexpected tournament page");
  }

  @Test
  void coverageListsEachEditionsStagesInPlayOrder() {
    List<TournamentPages.Game> games =
        List.of(
            game("LTA South", 2025, "LTA South 2025 Split 2 Playoffs", 6),
            game("LTA South", 2025, "LTA South 2025 Split 1", 1),
            game("LTA South", 2025, "LTA South 2025 Split 2", 4),
            game("LTA South", 2025, "LTA South 2025 Split 1", 2),
            game("CBLOL", 2024, "CBLOL 2024 Split 1", 0));

    assertThat(TournamentPages.coverage(games))
        .isEqualTo(
            "Torneios no banco: CBLOL 2024 (Split 1) e LTA South 2025 (Split 1, Split 2 e"
                + " Split 2 Playoffs), 5 jogos.");
  }

  @Test
  void coverageOfNothingSaysSo() {
    assertThat(TournamentPages.coverage(List.of())).isEqualTo("Torneios no banco: nenhum.");
  }

  private static TournamentPages.Game game(String league, int year, String tournament, int month) {
    return new TournamentPages.Game(
        league, year, tournament, LocalDateTime.of(2024 + month / 12, 1 + month % 12, 1, 17, 0));
  }
}
