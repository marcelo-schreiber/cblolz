package com.cblolz.transform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class OrganizationsTest {

  private static final LocalDateTime SPLIT_1 = LocalDateTime.of(2025, 2, 1, 17, 0);
  private static final LocalDateTime SPLIT_3 = LocalDateTime.of(2025, 8, 1, 17, 0);

  private static Map<String, String> rename(String from, String to, String verb) {
    return Map.of("OriginalName", from, "NewName", to, "Verb", verb);
  }

  @Test
  void aRenamedClubIsNamedAfterThePageThatPlayedLast() {
    List<Organizations.Team> teams =
        List.of(
            new Organizations.Team("Isurus Estral", "Isurus Estral", SPLIT_1),
            new Organizations.Team("Isurus", "Isurus", SPLIT_3),
            new Organizations.Team("LOUD", "LOUD", SPLIT_3));

    assertThat(
            Organizations.resolve(
                teams, List.of(rename("Isurus Estral", "Isurus", "rename")), List.of()))
        .containsExactly(
            Map.entry("Isurus Estral", "Isurus"),
            Map.entry("Isurus", "Isurus"),
            Map.entry("LOUD", "LOUD"));
  }

  @Test
  void chainsThroughPagesOutsideTheDataAndIgnoresCase() {
    List<Organizations.Team> teams =
        List.of(
            new Organizations.Team("Keyd Stars", "Keyd Stars", SPLIT_1),
            new Organizations.Team("Vivo Keyd Stars", "Vivo Keyd Stars", SPLIT_3));
    List<Map<String, String>> renames =
        List.of(
            rename("keyd stars", "Vivo Keyd", "Rename"),
            rename("Vivo Keyd", "Vivo Keyd Stars", "rebrand"));

    assertThat(Organizations.resolve(teams, renames, List.of()))
        .containsEntry("Keyd Stars", "Vivo Keyd Stars")
        .containsEntry("Vivo Keyd Stars", "Vivo Keyd Stars");
  }

  @Test
  void teamsOutsideTheDataJoinAClubOrGoByTheirCurrentPage() {
    List<Organizations.Team> teams =
        List.of(new Organizations.Team("Vivo Keyd Stars", "Vivo Keyd Stars", SPLIT_3));
    List<Map<String, String>> renames =
        List.of(
            rename("Keyd Stars", "Vivo Keyd Stars", "rename"),
            rename("Old Team", "New Team", "rename"));
    Map<String, String> organizations = Organizations.resolve(teams, renames, List.of());

    assertThat(
            Organizations.others(
                teams,
                organizations,
                renames,
                Map.of("Keyd Stars", "Vivo Keyd", "Old Team", "New Team", "CNB", "CNB")))
        .containsOnly(
            Map.entry("Keyd Stars", "Vivo Keyd Stars"),
            Map.entry("Old Team", "New Team"),
            Map.entry("CNB", "CNB"));
  }

  @Test
  void anAcquisitionIsAnotherClub() {
    List<Organizations.Team> teams =
        List.of(
            new Organizations.Team("Rock Solid", "Rock Solid", SPLIT_1),
            new Organizations.Team("Isurus", "Isurus", SPLIT_3));

    assertThat(
            Organizations.resolve(
                teams, List.of(rename("Rock Solid", "Isurus", "acquire")), List.of()))
        .containsEntry("Rock Solid", "Rock Solid")
        .containsEntry("Isurus", "Isurus");
  }

  @Test
  void theDisplayNameAndThePageAreTheSameTeam() {
    // Scoreboards and renames may use the page ("PaiN Gaming") or the name ("paiN Gaming").
    List<Organizations.Team> teams =
        List.of(
            new Organizations.Team("paiN Gaming", "PaiN Gaming", SPLIT_3),
            new Organizations.Team("paiN Academy", "PaiN Academy", SPLIT_1));

    assertThat(
            Organizations.resolve(
                teams, List.of(rename("PaiN Academy", "PaiN Gaming", "rename")), List.of()))
        .containsEntry("paiN Academy", "paiN Gaming");
  }

  @Test
  void overridesWinAndMayNameTeamsOutsideTheData() {
    List<Organizations.Team> teams =
        List.of(new Organizations.Team("Leviatan", "Leviatan", SPLIT_3));

    assertThat(
            Organizations.resolve(
                teams,
                List.of(),
                List.of(new TransformProperties.Organization("leviatan", "Leviatán"))))
        .containsEntry("Leviatan", "Leviatán");
    // The configuration covers every season; an older snapshot holds fewer teams.
    assertThat(
            Organizations.resolve(
                teams,
                List.of(),
                List.of(new TransformProperties.Organization("Flamengo MDL", "Flamengo MDL"))))
        .containsExactly(java.util.Map.entry("Leviatan", "Leviatan"));
  }

  @Test
  void unknownVerbsStopTheBuild() {
    assertThatThrownBy(
            () -> Organizations.resolve(List.of(), List.of(rename("A", "B", "merge")), List.of()))
        .hasMessageContaining("'merge'");
  }
}
