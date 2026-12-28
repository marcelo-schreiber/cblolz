package com.cblolz.transform;

import static com.cblolz.transform.Values.blankToNull;
import static com.cblolz.transform.Values.index;
import static com.cblolz.transform.Values.parseIntOrNull;
import static com.cblolz.transform.Values.required;
import static com.cblolz.transform.Values.requiredInt;
import static com.cblolz.transform.Values.utcTime;
import static java.nio.file.StandardCopyOption.ATOMIC_MOVE;
import static java.nio.file.StandardCopyOption.REPLACE_EXISTING;

import com.cblolz.RawFiles;
import com.cblolz.replay.ReplayExport;
import com.cblolz.replay.ReplayFiles;
import com.cblolz.transform.Tables.Champions;
import com.cblolz.transform.Tables.GameEvents;
import com.cblolz.transform.Tables.Games;
import com.cblolz.transform.Tables.ItemPurchases;
import com.cblolz.transform.Tables.ItemSales;
import com.cblolz.transform.Tables.Items;
import com.cblolz.transform.Tables.LevelUps;
import com.cblolz.transform.Tables.PicksBans;
import com.cblolz.transform.Tables.PlayerFrames;
import com.cblolz.transform.Tables.PlayerGameStats;
import com.cblolz.transform.Tables.Players;
import com.cblolz.transform.Tables.SpellCasts;
import com.cblolz.transform.Tables.TeamGameStats;
import com.cblolz.transform.Tables.Teams;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Builds {@code cblolz.duckdb} from a raw snapshot. Deterministic: the same snapshot always gives
 * the same database. Every game is cross-checked between Leaguepedia and the Riot JSON (champion
 * per role, winner, draft) and between the Riot timeline and the match totals (see {@link
 * TimelineRows}); a mismatch stops the build instead of producing wrong rows. The replays the site
 * plays ({@link ReplayExport}) are written next to the database.
 */
public final class Transformer {

  private static final Logger log = LoggerFactory.getLogger(Transformer.class);

  private final ObjectMapper json;
  private final RawSnapshot raw;
  private final TransformProperties properties;

  public Transformer(ObjectMapper json, TransformProperties properties) {
    this.json = json;
    this.raw = new RawSnapshot(properties.rawDir(), json);
    this.properties = properties;
  }

  public record Report(Map<String, Long> rowCounts, int warnings) {}

  public Report run() {
    Path output = properties.output().toAbsolutePath();
    // Not "<output>.tmp": that is DuckDB's own temp directory, created next to the database
    // whenever the app queries it.
    Path tmp = output.resolveSibling(output.getFileName() + ".building");
    try {
      Files.createDirectories(output.getParent());
      Files.deleteIfExists(tmp);
      Files.deleteIfExists(tmp.resolveSibling(tmp.getFileName() + ".wal"));
      Build build = new Build();
      Map<String, Long> counts;
      try (DuckDbWriter db = new DuckDbWriter(tmp.toString())) {
        db.runScript("/db/schema.sql");
        build.writeTo(db);
        db.runScript("/db/derived.sql");
        counts = db.rowCounts();
        db.checkpoint();
      }
      Path replays = ReplayFiles.directory(output);
      Path newReplays = replays.resolveSibling(replays.getFileName() + ".building");
      int games = ReplayExport.write(tmp, newReplays, json);
      Files.move(tmp, output, REPLACE_EXISTING, ATOMIC_MOVE);
      ReplayExport.delete(replays);
      Files.move(newReplays, replays, ATOMIC_MOVE);
      log.info("Wrote {} with {} ({} warnings)", output, counts, build.warnings);
      log.info("Wrote {} replays to {}", games, replays);
      return new Report(counts, build.warnings);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    } catch (SQLException e) {
      throw new IllegalStateException("DuckDB failed: " + e.getMessage(), e);
    }
  }

  /** One build: lookups from the raw snapshot, then rows per table. */
  private final class Build {

    private int warnings;
    // Expected in Riot's timelines, so counted instead of warned about.
    private int unclaimedMonsters;
    private int purchasesWithoutBuyer;
    private int unmatchedSaleUndos;
    private final DataDragon dataDragon = new DataDragon(raw);
    private final TeamRows teams = new TeamRows(raw, properties.organizations());
    private final PlayerRows players = new PlayerRows(raw, this::warn);
    private final StatsRows stats = new StatsRows(dataDragon, players.idByLink, this::warn);
    // Tournament page to what results and awards need to know about it, filled from its games.
    private final Map<String, HistoryRows.Tournament> playedTournaments = new TreeMap<>();
    private final List<Row> games = new ArrayList<>();
    private final List<Row> vods = new ArrayList<>();
    private int droppedVodLinks;
    private final List<Row> teamStats = new ArrayList<>();
    private final List<Row> playerStats = new ArrayList<>();
    private final List<Row> picksBans = new ArrayList<>();
    private final List<Row> gameEvents = new ArrayList<>();
    private final List<Row> playerFrames = new ArrayList<>();
    private final List<Row> itemPurchases = new ArrayList<>();
    private final List<Row> itemSales = new ArrayList<>();
    private final List<Row> levelUps = new ArrayList<>();
    private final List<Row> spellCasts = new ArrayList<>();
    private final List<TournamentPages.Game> coverage = new ArrayList<>();
    private final Map<String, String> acceptedMismatches =
        properties.acceptedMismatches().stream()
            .collect(
                Collectors.toMap(
                    TransformProperties.AcceptedMismatch::game,
                    TransformProperties.AcceptedMismatch::reason,
                    (a, b) -> {
                      throw new IllegalStateException(
                          "transform.accepted-mismatches lists a game twice");
                    },
                    HashMap::new));
    private final PlayoffStages stages =
        new PlayoffStages(properties.stages(), raw.cargo("tournaments"), raw.fetchedOn());

    void writeTo(DuckDbWriter db) {
      loadGames();
      db.insert(Teams.TABLE, teams.rows);
      db.insert(Players.TABLE, players.rows);
      db.insert(Champions.TABLE, dataDragon.champions.values());
      db.insert(Items.TABLE, dataDragon.items.values());
      db.insert(Games.TABLE, games);
      db.insert(TeamGameStats.TABLE, teamStats);
      db.insert(PlayerGameStats.TABLE, playerStats);
      db.insert(PicksBans.TABLE, picksBans);
      db.insert(GameEvents.TABLE, gameEvents);
      db.insert(PlayerFrames.TABLE, playerFrames);
      db.insert(ItemPurchases.TABLE, itemPurchases);
      db.insert(ItemSales.TABLE, itemSales);
      db.insert(LevelUps.TABLE, levelUps);
      db.insert(SpellCasts.TABLE, spellCasts);
      db.insert(Tables.GameVods.TABLE, vods);
      writeHistory(db);
      db.appendTableComment(Games.TABLE, TournamentPages.coverage(coverage));
    }

    /** Placings, awards and players' teams, after the games say who played where. */
    private void writeHistory(DuckDbWriter db) {
      TeamNames names = teams.names();
      db.insert(
          Tables.TournamentResults.TABLE,
          HistoryRows.results(raw.cargo("tournament_results"), playedTournaments, names));
      Map<String, String> tournamentOfGame =
          games.stream()
              .collect(
                  Collectors.toMap(game -> game.get(Games.ID), game -> game.get(Games.TOURNAMENT)));
      Map<HistoryRows.Played, Integer> teamOfPlayer = new HashMap<>();
      for (Row line : playerStats) {
        teamOfPlayer.put(
            new HistoryRows.Played(
                tournamentOfGame.get(line.get(PlayerGameStats.GAME_ID)),
                line.get(PlayerGameStats.PLAYER_ID)),
            line.get(PlayerGameStats.TEAM_ID));
      }
      List<Row> awards =
          HistoryRows.awards(
              raw.cargo("awards"), playedTournaments, names, players.byName, teamOfPlayer);
      db.insert(Tables.Awards.TABLE, awards);
      List<Map<String, String>> tenures = raw.cargo("tenures");
      db.insert(
          Tables.PlayerTeams.TABLE,
          HistoryRows.playerTeams(tenures, names, players.byName, teams.clubs(tenures, names)));
      Set<String> awarded =
          awards.stream().map(row -> row.get(Tables.Awards.TOURNAMENT)).collect(Collectors.toSet());
      db.appendTableComment(
          Tables.Awards.TABLE,
          TournamentPages.awardsCoverage(
              playedTournaments.entrySet().stream()
                  .filter(played -> awarded.contains(played.getValue().name()))
                  .map(Map.Entry::getKey)
                  .toList()));
    }

    private void loadGames() {
      Map<String, Map<String, String>> tournaments =
          index(raw.cargo("tournaments"), "OverviewPage");
      Map<String, Map<String, String>> series = index(raw.cargo("match_schedule"), "MatchId");
      Map<String, List<Map<String, String>>> postgame =
          raw.cargo("postgame_metadata").stream()
              .collect(Collectors.groupingBy(row -> row.get("GameId")));
      Map<String, Map<String, String>> drafts = index(raw.cargo("picks_and_bans"), "GameId");
      Map<String, Map<String, String>> schedule =
          index(raw.cargo("match_schedule_games"), "GameId");
      Map<String, List<Map<String, String>>> scoreboard =
          raw.cargo("scoreboard_players").stream()
              .collect(Collectors.groupingBy(row -> row.get("GameId")));
      List<Map<String, String>> sorted = new ArrayList<>(raw.cargo("scoreboard_games"));
      sorted.sort(Comparator.comparing(row -> row.get("GameId")));
      for (Map<String, String> game : sorted) {
        String gameId = game.get("GameId");
        Map<String, String> metadata =
            postgameOf(game, required(postgame, gameId, "postgame metadata"));
        String id = RawFiles.gameId(metadata.get("StatsPage"));
        try {
          if (!id.equals(game.get("RiotPlatformGameId"))) {
            throw new IllegalStateException(
                "Its Riot data is another game's: the scoreboard says "
                    + game.get("RiotPlatformGameId"));
          }
          RawSnapshot.RiotGame riot = raw.game(id);
          addGame(
              id,
              game,
              required(tournaments, game.get("OverviewPage"), "tournament"),
              series.get(game.get("MatchId")),
              required(scoreboard, gameId, "scoreboard players"),
              required(drafts, gameId, "picks and bans"),
              riot.match(),
              riot.timeline());
          addVods(id, schedule.get(gameId));
        } catch (RuntimeException e) {
          throw new IllegalStateException("Game " + id + " (" + gameId + "): " + e.getMessage(), e);
        }
      }
      stages.checkAllUsed();
      log.info(
          "VOD links: {} games with at least one, {} non-YouTube links dropped",
          vods.size(),
          droppedVodLinks);
      log.info(
          "Left out: {} monster kills no team got (killer team 300), {} purchases without a buyer,"
              + " {} sale undos without a sale",
          unclaimedMonsters,
          purchasesWithoutBuyer,
          unmatchedSaleUndos);
    }

    /** The game's YouTube links, if any; other links are dropped and counted. */
    private void addVods(String id, Map<String, String> schedule) {
      if (schedule == null) {
        return;
      }
      String[] fields = {"Vod", "VodGameStart", "VodPB", "VodPostgame"};
      String[] links = new String[fields.length];
      boolean any = false;
      for (int i = 0; i < fields.length; i++) {
        String value = schedule.get(fields[i]);
        if (VodLinks.dropped(value)) {
          droppedVodLinks++;
        }
        links[i] = VodLinks.youtube(value);
        any |= links[i] != null;
      }
      if (!any) {
        return;
      }
      Row row = Tables.GameVods.TABLE.row();
      row.set(Tables.GameVods.GAME_ID, id);
      row.set(Tables.GameVods.VOD_URL, links[0]);
      row.set(Tables.GameVods.GAME_START_URL, links[1]);
      row.set(Tables.GameVods.DRAFT_URL, links[2]);
      row.set(Tables.GameVods.POSTGAME_URL, links[3]);
      vods.add(row);
    }

    /** The team the schedule says won the series: none in a draw (best of 2) or not in it. */
    private Integer seriesWinner(Map<String, String> serie) {
      String winner = serie == null ? null : serie.get("Winner");
      return "1".equals(winner) || "2".equals(winner)
          ? teams.id(serie.get("Team" + winner), "Team" + winner)
          : null;
    }

    private void addGame(
        String id,
        Map<String, String> game,
        Map<String, String> tournament,
        Map<String, String> serie,
        List<Map<String, String>> scoreboard,
        Map<String, String> draft,
        JsonNode riot,
        JsonNode timeline) {
      int blue = teams.id(game.get("Team1"), "Team1");
      int red = teams.id(game.get("Team2"), "Team2");
      boolean blueWon = "1".equals(game.get("Winner"));
      JsonNode riotBlue = StatsRows.riotTeam(riot, 100);
      if (riotBlue.path("win").asBoolean() != blueWon) {
        throw new IllegalStateException("Leaguepedia and Riot disagree on the winner");
      }

      Row row = Games.TABLE.row();
      row.set(Games.ID, id);
      row.set(Games.SERIES_ID, game.get("MatchId"));
      row.set(Games.GAME_IN_SERIES, Integer.parseInt(game.get("NGameInMatch")));
      row.set(Games.BEST_OF, serie == null ? null : parseIntOrNull(serie.get("BestOf")));
      row.set(Games.LEAGUE, TournamentPages.league(tournament.get("OverviewPage")));
      row.set(Games.TOURNAMENT, tournament.get("Name"));
      row.set(Games.YEAR, TournamentPages.year(tournament.get("OverviewPage")));
      row.set(Games.COMPETITION, TournamentPages.competition(tournament.get("OverviewPage")));
      row.set(Games.SPLIT, TournamentPages.split(tournament.get("OverviewPage")));
      String tab = serie == null ? null : blankToNull(serie.get("Tab"));
      row.set(Games.PLAYOFFS, stages.isPlayoffs(tournament, tab));
      row.set(Games.ROUND_NAME, tab);
      row.set(Games.START_TIME_UTC, utcTime(game.get("DateTimeUTC")));
      row.set(Games.PATCH, blankToNull(game.get("Patch")));
      row.set(Games.GAME_VERSION, riot.path("gameVersion").asText(null));
      row.set(Games.DURATION_SECONDS, requiredInt(riot, "gameDuration"));
      row.set(Games.BLUE_TEAM_ID, blue);
      row.set(Games.RED_TEAM_ID, red);
      row.set(Games.WINNER_TEAM_ID, blueWon ? blue : red);
      row.set(Games.SERIES_WINNER_TEAM_ID, seriesWinner(serie));
      games.add(row);
      playedTournaments.merge(
          tournament.get("OverviewPage"),
          new HistoryRows.Tournament(
              row.get(Games.TOURNAMENT),
              row.get(Games.YEAR),
              row.get(Games.COMPETITION),
              row.get(Games.SPLIT),
              row.get(Games.PLAYOFFS),
              Set.of(blue, red)),
          HistoryRows.Tournament::with);
      coverage.add(
          new TournamentPages.Game(
              tournament.get("OverviewPage"),
              row.get(Games.YEAR),
              utcTime(game.get("DateTimeUTC"))));

      StatsRows.Dragons dragons = StatsRows.Dragons.from(timeline, row.get(Games.GAME_VERSION));
      teamStats.add(stats.teamRow(id, riot, 100, blue, red, dragons));
      teamStats.add(stats.teamRow(id, riot, 200, red, blue, dragons));

      JsonNode participants = riot.path("participants");
      Map<Integer, TimelineRows.Participant> byParticipantId = new TreeMap<>();
      Map<String, DraftRows.Played> played = new HashMap<>();
      for (Map<String, String> player : scoreboard) {
        int side = Integer.parseInt(player.get("Side"));
        JsonNode participant = stats.participantOf(player, participants);
        Row line =
            stats.playerRow(
                id,
                player,
                participants,
                participant,
                side == 1 ? blue : red,
                side == 1 ? red : blue);
        playerStats.add(line);
        spellCasts.addAll(stats.spellCastRows(id, participant, line));
        int playerId = line.get(PlayerGameStats.PLAYER_ID);
        String role = line.get(PlayerGameStats.ROLE);
        byParticipantId.put(
            requiredInt(participant, "participantId"),
            new TimelineRows.Participant(
                playerId, line.get(PlayerGameStats.TEAM_ID), line.get(PlayerGameStats.SIDE), role));
        played.put(
            side + "/" + role,
            new DraftRows.Played(playerId, line.get(PlayerGameStats.CHAMPION_ID)));
      }
      if (byParticipantId.size() != 10) {
        throw new IllegalStateException(
            "Expected 10 participants, the scoreboard gives " + byParticipantId.size());
      }

      picksBans.addAll(
          DraftRows.rows(
              id,
              draft,
              List.of(game.get("Team1"), game.get("Team2")),
              List.of(blue, red),
              dataDragon::championId,
              championId -> dataDragon.champions.get(championId).get(Champions.NAME),
              played));

      TimelineRows timelineRows =
          new TimelineRows(id, byParticipantId, Map.of(100, blue, 200, red));
      String accepted = acceptedMismatches.remove(id);
      if (accepted != null) {
        timelineRows.acceptingMismatches();
      }
      TimelineRows rows = timelineRows.read(timeline, riot);
      if (accepted != null) {
        if (rows.mismatches.isEmpty()) {
          throw new IllegalStateException(
              "transform.accepted-mismatches lists it, but it passes every check: remove it");
        }
        rows.mismatches.forEach(m -> warn("Game %s (accepted: %s): %s".formatted(id, accepted, m)));
      }
      if (rows.unmatchedUndos > 0) {
        warn("Game %s: %d purchase undos without a purchase".formatted(id, rows.unmatchedUndos));
      }
      unmatchedSaleUndos += rows.unmatchedSaleUndos;
      unclaimedMonsters += rows.unclaimedMonsters;
      purchasesWithoutBuyer += rows.purchasesWithoutBuyer;
      gameEvents.addAll(rows.events);
      playerFrames.addAll(rows.frames);
      itemPurchases.addAll(rows.purchases);
      itemSales.addAll(rows.sales);
      levelUps.addAll(rows.levelUps);
    }

    /**
     * A remade game can have two Riot games on Leaguepedia (2024 Split 2): the one played to the
     * end is the scoreboard's RiotPlatformGameId.
     */
    private static Map<String, String> postgameOf(
        Map<String, String> game, List<Map<String, String>> rows) {
      if (rows.size() == 1) {
        return rows.getFirst();
      }
      List<Map<String, String>> matching =
          rows.stream()
              .filter(row ->
                  row.get("RiotPlatformGameId") != null
                      && row.get("RiotPlatformGameId").equals(game.get("RiotPlatformGameId")))
              .toList();
      if (matching.size() != 1) {
        throw new IllegalStateException(
            "%d Riot games for %s and none is the scoreboard's %s"
                .formatted(rows.size(), game.get("GameId"), game.get("RiotPlatformGameId")));
      }
      return matching.getFirst();
    }

    private void warn(String message) {
      warnings++;
      log.warn(message);
    }
  }

  /** Dragon kills from the timeline, split into elemental and Elder, plus who got the soul. */
  /** A number {@link MatchV4} may mark as unknown (JSON null); a missing field still throws. */
  /** Leaguepedia times look like "2025-01-25 17:00:00" (UTC). */
}
