package com.cblolz.ingest;

import static java.util.stream.Collectors.joining;

import com.cblolz.leaguepedia.CargoQuery;
import java.util.Collection;
import java.util.List;
import java.util.stream.IntStream;
import java.util.stream.Stream;

/**
 * The Cargo queries that make up a raw snapshot. Field names were checked against {@code
 * action=cargofields}. Aliases avoid underscores, which Cargo turns into spaces in the output, and
 * list fields use {@code __full} to come back whole.
 */
final class IngestQueries {

  record NamedQuery(String name, CargoQuery query) {}

  private IngestQueries() {}

  /** Queries that only depend on the tournaments (OverviewPage values). */
  static List<NamedQuery> forTournaments(Collection<String> overviewPages) {
    return List.of(
        new NamedQuery(
            "tournaments",
            CargoQuery.from(
                    "Tournaments=T",
                    "T.Name, T.OverviewPage, T.DateStart, T.Date, T.League, T.Region, T.Split,"
                        + " T.SplitNumber, T.IsPlayoffs, T.TournamentLevel, T.Year")
                .withWhere(in("T.OverviewPage", overviewPages))
                .withOrderBy("T.OverviewPage")),
        new NamedQuery(
            "scoreboard_games",
            CargoQuery.from(
                    "ScoreboardGames=SG",
                    "SG.GameId, SG.MatchId, SG.OverviewPage, SG.Tournament,"
                        + " SG.N_GameInMatch=NGameInMatch, SG.DateTime_UTC=DateTimeUTC,"
                        + " SG.Team1, SG.Team2, SG.WinTeam, SG.LossTeam, SG.Winner,"
                        + " SG.Team1Score, SG.Team2Score, SG.Gamelength,"
                        + " SG.Gamelength_Number=GamelengthMinutes, SG.Patch,"
                        + " SG.Team1Kills, SG.Team2Kills, SG.Team1Gold, SG.Team2Gold,"
                        + " SG.Team1Towers, SG.Team2Towers, SG.Team1Inhibitors, SG.Team2Inhibitors,"
                        + " SG.Team1Dragons, SG.Team2Dragons, SG.Team1Elders, SG.Team2Elders,"
                        + " SG.Team1Barons, SG.Team2Barons, SG.Team1RiftHeralds, SG.Team2RiftHeralds,"
                        + " SG.Team1VoidGrubs, SG.Team2VoidGrubs, SG.Team1Atakhans, SG.Team2Atakhans,"
                        + " SG.Team1Picks__full=Team1Picks, SG.Team2Picks__full=Team2Picks,"
                        + " SG.Team1Bans__full=Team1Bans, SG.Team2Bans__full=Team2Bans,"
                        + " SG.RiotPlatformGameId")
                .withWhere(in("SG.OverviewPage", overviewPages))
                .withOrderBy("SG.GameId")),
        new NamedQuery(
            "scoreboard_players",
            CargoQuery.from(
                    "ScoreboardPlayers=SP",
                    "SP.GameId, SP.MatchId, SP.OverviewPage, SP.DateTime_UTC=DateTimeUTC,"
                        + " SP.Name, SP.Link, SP.Team, SP.TeamVs, SP.Side, SP.Role,"
                        + " SP.Role_Number=RoleNumber, SP.IngameRole, SP.Champion,"
                        + " SP.Kills, SP.Deaths, SP.Assists, SP.Gold, SP.CS,"
                        + " SP.DamageToChampions, SP.VisionScore, SP.TeamKills, SP.TeamGold,"
                        + " SP.PlayerWin, SP.SummonerSpells__full=SummonerSpells,"
                        + " SP.KeystoneRune, SP.Pentakills")
                .withWhere(in("SP.OverviewPage", overviewPages))
                .withOrderBy("SP.GameId, SP.Side, SP.Role_Number")),
        new NamedQuery(
            "picks_and_bans",
            CargoQuery.from("PicksAndBansS7=PB", draftFields())
                .withWhere(in("PB.OverviewPage", overviewPages))
                .withOrderBy("PB.GameId")),
        new NamedQuery(
            "match_schedule",
            CargoQuery.from(
                    "MatchSchedule=MS",
                    "MS.MatchId, MS.OverviewPage, MS.DateTime_UTC=DateTimeUTC, MS.Team1,"
                        + " MS.Team2, MS.Winner, MS.Team1Score, MS.Team2Score, MS.BestOf,"
                        + " MS.Round, MS.Phase, MS.Tab, MS.MatchDay, MS.IsTiebreaker, MS.FF,"
                        + " MS.MVP, MS.Patch, MS.ShownName")
                .withWhere(in("MS.OverviewPage", overviewPages))
                .withOrderBy("MS.MatchId")),
        new NamedQuery(
            "match_schedule_games",
            CargoQuery.from(
                    "MatchScheduleGame=MSG",
                    "MSG.GameId, MSG.MatchId, MSG.OverviewPage, MSG.N_GameInMatch=NGameInMatch,"
                        + " MSG.Blue, MSG.Red, MSG.Winner, MSG.MVP, MSG.IsRemake,"
                        + " MSG.IsChronobreak, MSG.FF, MSG.RiotPlatformGameId,"
                        // YouTube links for the replay (not for the LLM): see media.game_vods.
                        + " MSG.Vod, MSG.VodGameStart, MSG.VodPB, MSG.VodPostgame")
                .withWhere(in("MSG.OverviewPage", overviewPages))
                .withOrderBy("MSG.GameId")),
        new NamedQuery(
            "postgame_metadata",
            CargoQuery.from(
                    "PostgameJsonMetadata=PJ",
                    "PJ.GameId, PJ.MatchId, PJ.OverviewPage, PJ.N_GameInMatch=NGameInMatch,"
                        + " PJ.StatsPage, PJ.TimelinePage, PJ.RiotPlatformGameId")
                .withWhere(in("PJ.OverviewPage", overviewPages))
                .withOrderBy("PJ.GameId")),
        // Final placings: the titles. A tournament page holds its final standings, ties as "5-6".
        new NamedQuery(
            "tournament_results",
            CargoQuery.from(
                    "TournamentResults=TR",
                    "TR.OverviewPage, TR.Team, TR.Place, TR.Place_Number=PlaceNumber,"
                        + " TR.Qualified")
                .withWhere(in("TR.OverviewPage", overviewPages))
                .withOrderBy("TR.OverviewPage, TR.Place_Number, TR.Team")),
        new NamedQuery(
            "awards",
            CargoQuery.from(
                    "IndividualAchievements=IA",
                    "IA.OverviewPage, IA.Player, IA.Team, IA.AchievementType, IA.Display")
                .withWhere(in("IA.OverviewPage", overviewPages))
                .withOrderBy("IA.OverviewPage, IA.Display, IA.Player")));
  }

  /** Team infoboxes; scoreboard team names are team page names. */
  static NamedQuery teams(Collection<String> teamPages) {
    return new NamedQuery(
        "teams",
        CargoQuery.from(
                "Teams=T",
                "T.Name, T.OverviewPage, T.Short, T.Region, T.Location, T.IsDisbanded,"
                    + " T.RenamedTo")
            .withWhere(in("T.OverviewPage", teamPages))
            .withOrderBy("T.OverviewPage"));
  }

  /**
   * Which team page each name redirects to. Scoreboards use the name a team had when it played
   * ("Netshoes Miners"), while the Teams table only has the page under its current name ("Miners").
   */
  static NamedQuery teamRedirects(Collection<String> names) {
    return new NamedQuery(
        "team_redirects",
        CargoQuery.from("TeamRedirects=TR", "TR.AllName, TR._pageName=Page")
            .withWhere(in("TR.AllName", names))
            .withOrderBy("TR.AllName, TR._pageName"));
  }

  /**
   * Team renames, rebrands and acquisitions that involve any of these names (team page names and
   * display names): how a club's pages connect across seasons.
   */
  static NamedQuery teamRenames(Collection<String> names) {
    return new NamedQuery(
        "team_renames",
        CargoQuery.from(
                "TeamRenames=TR", "TR.Date, TR.OriginalName, TR.NewName, TR.Verb, TR.IsSamePage")
            .withWhere(in("TR.OriginalName", names) + " OR " + in("TR.NewName", names))
            .withOrderBy("TR.Date, TR.OriginalName, TR.NewName"));
  }

  /** Player infoboxes, resolved through PlayerRedirects because players rename. */
  static NamedQuery players(Collection<String> playerLinks) {
    return new NamedQuery(
        "players",
        CargoQuery.from(
                "PlayerRedirects=PR, Players=P",
                "PR.AllName, P.OverviewPage, P.ID, P.Name, P.NativeName, P.Country,"
                    + " P.NationalityPrimary, P.Birthdate, P.Role, P.Team, P.Residency,"
                    + " P.IsRetired")
            .withJoinOn("PR.OverviewPage=P.OverviewPage")
            .withWhere(in("PR.AllName", playerLinks))
            .withOrderBy("PR.AllName, P.OverviewPage"));
  }

  /**
   * Every stint of these players at any team, back to before the games in the data. Tenures names a
   * player as they were called at the time, so it joins through PlayerRedirects.
   */
  static NamedQuery tenures(Collection<String> playerPages) {
    return new NamedQuery(
        "tenures",
        CargoQuery.from(
                "PlayerRedirects=PR, Tenures=T",
                "PR.OverviewPage=Page, T.Team, T.DateJoin, T.DateLeave")
            .withJoinOn("PR.AllName=T.Player")
            .withWhere(in("PR.OverviewPage", playerPages) + " AND T.Team IS NOT NULL")
            .withOrderBy("PR.OverviewPage, T.DateJoin, T.Team"));
  }

  static String in(String column, Collection<String> values) {
    // MySQL reads a backslash as an escape: before the closing quote, it would open the text again.
    values.stream()
        .filter(value -> value.contains("\\"))
        .findFirst()
        .ifPresent(value -> {
          throw new IllegalStateException("A name with a backslash: " + value);
        });
    return column
        + " IN ("
        + values.stream().map(v -> "'" + v.replace("'", "''") + "'").collect(joining(", "))
        + ")";
  }

  private static String draftFields() {
    Stream<String> slots =
        Stream.of("Ban", "Pick", "Role")
            .flatMap(kind ->
                Stream.of("Team1", "Team2")
                    .flatMap(team -> IntStream.rangeClosed(1, 5).mapToObj(i -> team + kind + i)));
    return Stream.concat(
            Stream.of(
                "GameId",
                "MatchId",
                "OverviewPage",
                "N_GameInMatch=NGameInMatch",
                "Team1",
                "Team2",
                "Winner",
                "Team1PicksByRoleOrder",
                "Team2PicksByRoleOrder",
                "Phase",
                "IsComplete"),
            slots)
        .map(field -> "PB." + field)
        .collect(joining(", "));
  }
}
