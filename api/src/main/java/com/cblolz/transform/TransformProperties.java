package com.cblolz.transform;

import java.nio.file.Path;
import java.util.List;
import java.util.Objects;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Where the raw snapshot is and where the database goes. Set in application-transform.yml. */
@ConfigurationProperties(prefix = "transform")
public record TransformProperties(
    Path rawDir,
    Path output,
    List<Organization> organizations,
    List<TeamNicknames> teamNicknames,
    List<Stages> stages,
    List<AcceptedMismatch> acceptedMismatches) {

  /**
   * Overrides the organization of a team. Organizations come from Leaguepedia's TeamRenames (see
   * {@link Organizations}); this is for the clubs it gets wrong or misses.
   */
  public record Organization(String team, String organization) {}

  /**
   * What fans call a team, when no source of ours has it ("Mengão"). Short names ("VKS") come from
   * Leaguepedia by themselves.
   *
   * @param team Teams.Name; may name a team a snapshot does not hold
   */
  public record TeamNicknames(String team, List<String> nicknames) {
    public TeamNicknames {
      Objects.requireNonNull(team, "transform.team-nicknames[].team");
      nicknames = nicknames == null ? List.of() : List.copyOf(nicknames);
    }
  }

  /**
   * The playoff tabs of a tournament page that is not a playoffs page. Leaguepedia's IsPlayoffs is
   * per page, and some pages hold the regular season and the playoffs together (LTA South 2025
   * Split 3). A page whose tabs are not all "Week N" or "Day N" must be listed here, even with no
   * playoff tabs (a group stage), so a new season never gets its playoffs marked as regular games.
   *
   * @param tournament the page, as Tournaments.OverviewPage (e.g. "LTA South/2025 Season/Split 3")
   * @param playoffTabs the MatchSchedule tabs that are playoffs (e.g. "Round 1", "Finals")
   */
  public record Stages(String tournament, List<String> playoffTabs) {
    public Stages {
      Objects.requireNonNull(tournament, "transform.stages[].tournament");
      playoffTabs = playoffTabs == null ? List.of() : List.copyOf(playoffTabs);
    }
  }

  /**
   * A game whose Riot timeline and match JSON disagree in a way no rule explains (a Riot data
   * error): its timeline checks warn instead of stopping the build. An accepted game that passes
   * every check stops the build, so the list never goes stale.
   *
   * @param game games.id, e.g. "ESPORTSTMNT04_2450333"
   * @param reason what is wrong, for the next reader
   */
  public record AcceptedMismatch(String game, String reason) {
    public AcceptedMismatch {
      Objects.requireNonNull(game, "transform.accepted-mismatches[].game");
      Objects.requireNonNull(reason, "transform.accepted-mismatches[].reason");
    }
  }

  public TransformProperties {
    Objects.requireNonNull(rawDir, "transform.raw-dir");
    Objects.requireNonNull(output, "transform.output");
    organizations = organizations == null ? List.of() : List.copyOf(organizations);
    teamNicknames = teamNicknames == null ? List.of() : List.copyOf(teamNicknames);
    stages = stages == null ? List.of() : List.copyOf(stages);
    acceptedMismatches = acceptedMismatches == null ? List.of() : List.copyOf(acceptedMismatches);
  }
}
