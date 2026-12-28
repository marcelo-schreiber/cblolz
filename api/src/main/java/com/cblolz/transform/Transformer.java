package com.cblolz.transform;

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
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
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

  private static final Map<String, String> ROLES =
      Map.of("Top", "top", "Jungle", "jungle", "Mid", "mid", "Bot", "adc", "Support", "support");

  /** Dragon souls came with the 2020 preseason; before it, a fourth dragon gave no soul. */
  private static final String FIRST_SOUL_VERSION = "9.23";

  private static final String FIRST_VOID_GRUB_VERSION = "14.1";
  private static final String FIRST_ATAKHAN_VERSION = "15.1";

  /** A TeamRedirects name that is a team's code, like "VKS". */
  private static final Pattern TEAM_CODE = Pattern.compile("[A-Z0-9]{2,5}");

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
    private final Map<Integer, Row> champions = new TreeMap<>();
    private final Map<Integer, Row> items = new TreeMap<>();
    private final Map<Integer, String> runes = new HashMap<>();
    private final Map<Integer, String> summonerSpells = new HashMap<>();
    private final Map<String, Integer> teamIds = new HashMap<>();
    private final List<Row> teams = new ArrayList<>();
    private final Map<String, Integer> playerIdByLink = new HashMap<>();
    private final List<Row> players = new ArrayList<>();
    private final Map<String, HistoryRows.Player> playersByName = new HashMap<>();
    private final List<Organizations.Team> teamsInData = new ArrayList<>();
    private final Map<String, String> organizations = new HashMap<>();
    private final Map<String, String> teamPageByName = new HashMap<>();
    private final List<TeamNames.Team> teamNames = new ArrayList<>();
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
    private final Map<String, Integer> championIdByLetters = new HashMap<>();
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
      loadDataDragon();
      loadTeams();
      loadPlayers();
      loadGames();
      db.insert(Teams.TABLE, teams);
      db.insert(Players.TABLE, players);
      db.insert(Champions.TABLE, champions.values());
      db.insert(Items.TABLE, items.values());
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
      TeamNames names = new TeamNames(teamNames, teamPageByName);
      db.insert(
          Tables.TournamentResults.TABLE,
          HistoryRows.results(raw.cargo("tournament_results"), playedTournaments, names));
      Map<String, String> tournamentOfGame =
          games.stream()
              .collect(
                  Collectors.toMap(game -> game.get(Games.ID), game -> game.get(Games.TOURNAMENT)));
      Map<HistoryRows.Played, Integer> teamOfPlayer = new HashMap<>();
      for (Row stats : playerStats) {
        teamOfPlayer.put(
            new HistoryRows.Played(
                tournamentOfGame.get(stats.get(PlayerGameStats.GAME_ID)),
                stats.get(PlayerGameStats.PLAYER_ID)),
            stats.get(PlayerGameStats.TEAM_ID));
      }
      List<Row> awards =
          HistoryRows.awards(
              raw.cargo("awards"), playedTournaments, names, playersByName, teamOfPlayer);
      db.insert(Tables.Awards.TABLE, awards);
      Map<String, String> others = new TreeMap<>();
      for (Map<String, String> tenure : raw.cargo("tenures")) {
        String team = blankToNull(tenure.get("Team"));
        if (team != null) {
          others.put(team, names.page(team));
        }
      }
      Map<String, String> clubs =
          new HashMap<>(
              Organizations.others(teamsInData, organizations, raw.cargo("team_renames"), others));
      // A name that played in the data keeps its club, override included.
      for (String team : others.keySet()) {
        Integer id = teamIds.get(lower(team));
        if (id != null) {
          clubs.put(team, teams.get(id - 1).get(Teams.ORGANIZATION));
        }
      }
      db.insert(
          Tables.PlayerTeams.TABLE,
          HistoryRows.playerTeams(raw.cargo("tenures"), names, playersByName, clubs));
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

    private void loadDataDragon() {
      List<String> versions = raw.ddragonVersions();
      String latest = versions.get(versions.size() - 1);
      JsonNode titles = raw.ddragon(latest, "pt_BR", "champion.json").path("data");
      for (JsonNode champion : raw.ddragon(latest, "en_US", "champion.json").path("data")) {
        Row row = Champions.TABLE.row();
        row.set(Champions.ID, Integer.parseInt(champion.path("key").asText()));
        row.set(Champions.DDRAGON_KEY, champion.path("id").asText());
        row.set(Champions.NAME, champion.path("name").asText());
        row.set(
            Champions.TITLE, titles.path(champion.path("id").asText()).path("title").asText(null));
        List<String> tags = new ArrayList<>();
        champion.path("tags").forEach(tag -> tags.add(tag.asText()));
        row.set(Champions.CLASSES, tags);
        champions.put(row.get(Champions.ID), row);
        championIdByLetters.put(letters(row.get(Champions.NAME)), row.get(Champions.ID));
      }
      // Oldest to newest, so each item keeps its most recent name and price.
      for (String version : versions) {
        JsonNode portuguese = raw.ddragon(version, "pt_BR", "item.json").path("data");
        raw.ddragon(version, "en_US", "item.json")
            .path("data")
            .properties()
            .forEach(entry -> {
              Row row = Items.TABLE.row();
              row.set(Items.ID, Integer.parseInt(entry.getKey()));
              row.set(
                  Items.NAME_PT,
                  portuguese
                      .path(entry.getKey())
                      .path("name")
                      .asText(entry.getValue().path("name").asText()));
              row.set(Items.NAME_EN, entry.getValue().path("name").asText());
              row.set(Items.TOTAL_COST, entry.getValue().path("gold").path("total").asInt());
              items.put(row.get(Items.ID), row);
            });
        for (JsonNode spell : raw.ddragon(version, "en_US", "summoner.json").path("data")) {
          summonerSpells.put(
              Integer.parseInt(spell.path("key").asText()), spell.path("name").asText());
        }
        for (JsonNode tree : raw.ddragon(version, "en_US", "runesReforged.json")) {
          runes.put(tree.path("id").asInt(), tree.path("name").asText());
          for (JsonNode slot : tree.path("slots")) {
            for (JsonNode rune : slot.path("runes")) {
              runes.put(rune.path("id").asInt(), rune.path("name").asText());
            }
          }
        }
      }
    }

    /**
     * One team per name it played under, as the scoreboards spell it: Leaguepedia moves a team's
     * page when it renames, so "Netshoes Miners" (2022) redirects to the page "Miners". The page
     * (through TeamRedirects) gives the infobox; renames and shared pages give the club.
     */
    private void loadTeams() {
      Map<String, Map<String, String>> infoByPage = new HashMap<>();
      for (Map<String, String> row : raw.cargo("teams")) {
        infoByPage.putIfAbsent(lower(row.get("OverviewPage")), row);
      }
      Map<String, String> pageByName = new HashMap<>();
      Map<String, List<String>> codesByPage = new HashMap<>();
      for (Map<String, String> row : raw.cargo("team_redirects")) {
        pageByName.putIfAbsent(lower(row.get("AllName")), row.get("Page"));
        // Only codes: a longer redirect is another name of the club, from another period.
        if (TEAM_CODE.matcher(row.get("AllName")).matches()) {
          codesByPage
              .computeIfAbsent(lower(row.get("Page")), page -> new ArrayList<>())
              .add(row.get("AllName"));
        }
      }
      Map<String, List<String>> nicknames = new HashMap<>();
      properties
          .teamNicknames()
          .forEach(team -> nicknames.put(lower(team.team()), team.nicknames()));
      teamPageByName.putAll(pageByName);
      Map<String, String> spellingByName = new TreeMap<>();
      Map<String, LocalDateTime> lastPlayed = new HashMap<>();
      for (Map<String, String> game : raw.cargo("scoreboard_games")) {
        LocalDateTime start = utcTime(game.get("DateTimeUTC"));
        for (String side : List.of("Team1", "Team2")) {
          String name = game.get(side);
          // Two spellings of one name (case only): the first in alphabetical order, every run.
          spellingByName.merge(lower(name), name, (a, b) -> a.compareTo(b) <= 0 ? a : b);
          lastPlayed.merge(lower(name), start, (a, b) -> a.isAfter(b) ? a : b);
        }
      }
      Map<String, Map<String, String>> infoByName = new HashMap<>();
      for (String name : spellingByName.values()) {
        String page = pageByName.getOrDefault(lower(name), name);
        Map<String, String> info = infoByPage.get(lower(page));
        if (info == null) {
          throw new IllegalStateException(
              "No Leaguepedia team page for '%s' (redirects to '%s')".formatted(name, page));
        }
        infoByName.put(name, info);
        teamsInData.add(
            new Organizations.Team(name, info.get("OverviewPage"), lastPlayed.get(lower(name))));
      }
      organizations.putAll(
          Organizations.resolve(
              teamsInData, raw.cargo("team_renames"), properties.organizations()));
      int id = 1;
      for (String name : spellingByName.values()) {
        Map<String, String> info = infoByName.get(name);
        Row team = Teams.TABLE.row();
        team.set(Teams.ID, id);
        team.set(Teams.NAME, name);
        // The infobox's short name is the current name's: an older name gets none.
        team.set(
            Teams.SHORT_NAME,
            lower(info.get("Name")).equals(lower(name)) ? blankToNull(info.get("Short")) : null);
        team.set(Teams.COUNTRY, blankToNull(info.get("Location")));
        team.set(Teams.ORGANIZATION, organizations.get(name));
        String club = organizations.get(name);
        List<String> names = new ArrayList<>(List.of(name, club));
        for (Map<String, String> page : Arrays.asList(info, infoByName.get(club))) {
          if (page != null) { // An overridden organization may be no team's name.
            names.add(Objects.requireNonNullElse(page.get("Short"), ""));
            names.addAll(codesByPage.getOrDefault(lower(page.get("OverviewPage")), List.of()));
          }
        }
        names.addAll(nicknames.getOrDefault(lower(name), List.of()));
        team.set(Teams.ALL_NAMES, allNames(names));
        team.set(Teams.LEAGUEPEDIA_PAGE, info.get("OverviewPage"));
        teams.add(team);
        teamIds.put(lower(name), id);
        teamNames.add(
            new TeamNames.Team(id, name, info.get("OverviewPage"), blankToNull(info.get("Short"))));
        id++;
      }
    }

    private int teamId(String name, String context) {
      Integer id = teamIds.get(lower(name));
      if (id == null) {
        throw new IllegalStateException("Unknown team '%s' in %s".formatted(name, context));
      }
      return id;
    }

    private void loadPlayers() {
      Map<String, Map<String, String>> infoByName = new HashMap<>();
      for (Map<String, String> row : raw.cargo("players")) {
        infoByName.putIfAbsent(lower(row.get("AllName")), row);
      }
      List<Map<String, String>> scoreboard = raw.cargo("scoreboard_players");
      // A player who renamed mid-season has two Links but one page: one row per page.
      Map<String, String> pageByLink = new LinkedHashMap<>();
      Map<String, Map<String, Long>> rolesByPage = new HashMap<>();
      for (Map<String, String> row : scoreboard) {
        Map<String, String> info = infoByName.get(lower(row.get("Link")));
        String page = info != null ? info.get("OverviewPage") : row.get("Link");
        pageByLink.put(row.get("Link"), page);
        rolesByPage
            .computeIfAbsent(page, p -> new HashMap<>())
            .merge(role(row.get("Role")), 1L, (a, b) -> a + b);
      }
      Map<String, Map<String, String>> infoByPage = new HashMap<>();
      pageByLink.forEach((link, page) -> infoByPage.putIfAbsent(page, infoByName.get(lower(link))));
      List<String> pages =
          infoByPage.keySet().stream().sorted(Comparator.comparing(Transformer::lower)).toList();
      Map<String, Integer> idByPage = new HashMap<>();
      int id = 1;
      for (String page : pages) {
        Map<String, String> info = infoByPage.get(page);
        if (info == null) {
          warn("No Leaguepedia infobox for player " + page);
        }
        Row player = Players.TABLE.row();
        player.set(Players.ID, id);
        player.set(
            Players.NICKNAME, info != null && !info.get("ID").isBlank() ? info.get("ID") : page);
        player.set(
            Players.REAL_NAME, info == null ? null : blankToNull(unescapeHtml(info.get("Name"))));
        player.set(Players.COUNTRY, info == null ? null : blankToNull(info.get("Country")));
        String birth = info == null ? null : blankToNull(info.get("Birthdate"));
        player.set(Players.BIRTH_DATE, birth == null ? null : LocalDate.parse(birth));
        player.set(
            Players.MAIN_ROLE,
            rolesByPage.get(page).entrySet().stream()
                .max(
                    Map.Entry.<String, Long>comparingByValue()
                        .thenComparing(Map.Entry.comparingByKey()))
                .orElseThrow()
                .getKey());
        player.set(Players.LEAGUEPEDIA_PAGE, page);
        String retired = info == null ? null : blankToNull(info.get("IsRetired"));
        player.set(Players.RETIRED, retired == null ? null : "1".equals(retired));
        players.add(player);
        playersByName.put(lower(page), new HistoryRows.Player(id, player.get(Players.NICKNAME)));
        idByPage.put(page, id++);
      }
      pageByLink.forEach((link, page) -> playerIdByLink.put(link, idByPage.get(page)));
      pageByLink.forEach(
          (link, page) -> playersByName.putIfAbsent(lower(link), playersByName.get(lower(page))));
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
          ? teamId(serie.get("Team" + winner), "Team" + winner)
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
      int blue = teamId(game.get("Team1"), "Team1");
      int red = teamId(game.get("Team2"), "Team2");
      boolean blueWon = "1".equals(game.get("Winner"));
      JsonNode riotBlue = riotTeam(riot, 100);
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

      Dragons dragons = Dragons.from(timeline, row.get(Games.GAME_VERSION));
      teamStats.add(teamRow(id, riot, 100, blue, red, dragons));
      teamStats.add(teamRow(id, riot, 200, red, blue, dragons));

      JsonNode participants = riot.path("participants");
      Map<Integer, TimelineRows.Participant> byParticipantId = new TreeMap<>();
      Map<String, DraftRows.Played> played = new HashMap<>();
      for (Map<String, String> player : scoreboard) {
        int side = Integer.parseInt(player.get("Side"));
        JsonNode participant = participantOf(player, participants);
        Row stats =
            playerRow(
                id,
                player,
                participants,
                participant,
                side == 1 ? blue : red,
                side == 1 ? red : blue);
        playerStats.add(stats);
        spellCasts.addAll(spellCastRows(id, participant, stats));
        int playerId = stats.get(PlayerGameStats.PLAYER_ID);
        String role = stats.get(PlayerGameStats.ROLE);
        byParticipantId.put(
            requiredInt(participant, "participantId"),
            new TimelineRows.Participant(
                playerId,
                stats.get(PlayerGameStats.TEAM_ID),
                stats.get(PlayerGameStats.SIDE),
                role));
        played.put(
            side + "/" + role,
            new DraftRows.Played(playerId, stats.get(PlayerGameStats.CHAMPION_ID)));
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
              this::championIdByName,
              championId -> champions.get(championId).get(Champions.NAME),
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
     * Six rows per player: casts of Q, W, E and R, then of each summoner spell, named as Data
     * Dragon names it. The names must be the scoreboard's summoner_spells. No rows when Riot does
     * not say the casts ({@link MatchV4}); the names are still checked.
     */
    private List<Row> spellCastRows(String gameId, JsonNode p, Row stats) {
      Map<String, Integer> casts = new LinkedHashMap<>();
      List<String> abilities = List.of("Q", "W", "E", "R");
      boolean known = true;
      for (int slot = 1; slot <= 4; slot++) {
        Integer count = intOrNull(p, "spell" + slot + "Casts");
        known &= count != null;
        casts.put(abilities.get(slot - 1), count);
      }
      for (int slot = 1; slot <= 2; slot++) {
        int key = requiredInt(p, "spell" + slot + "Id");
        String name = summonerSpells.get(key);
        if (name == null) {
          throw new IllegalStateException("Unknown summoner spell " + key);
        }
        Integer count = intOrNull(p, "summoner" + slot + "Casts");
        known &= count != null;
        casts.merge(name, count == null ? 0 : count, (a, b) -> a + b);
      }
      List<String> scoreboard = stats.get(PlayerGameStats.SUMMONER_SPELLS);
      Set<String> riot = new TreeSet<>(casts.keySet());
      riot.removeAll(abilities);
      if (scoreboard != null && !riot.equals(new TreeSet<>(scoreboard))) {
        throw new IllegalStateException(
            "Riot gives summoner spells %s, the scoreboard %s".formatted(riot, scoreboard));
      }
      if (!known) {
        return List.of();
      }
      List<Row> rows = new ArrayList<>();
      casts.forEach((spell, count) -> {
        Row row = SpellCasts.TABLE.row();
        row.set(SpellCasts.GAME_ID, gameId);
        row.set(SpellCasts.PLAYER_ID, stats.get(PlayerGameStats.PLAYER_ID));
        row.set(SpellCasts.TEAM_ID, stats.get(PlayerGameStats.TEAM_ID));
        row.set(SpellCasts.SPELL, spell);
        row.set(SpellCasts.CASTS, count);
        rows.add(row);
      });
      return rows;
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

    private Integer championIdByName(String name) {
      Integer championId = championIdByLetters.get(letters(name));
      if (championId == null) {
        throw new IllegalStateException("Unknown champion " + name);
      }
      return championId;
    }

    private Row teamRow(
        String gameId, JsonNode riot, int riotTeamId, int team, int opponent, Dragons dragons) {
      JsonNode objectives = riotTeam(riot, riotTeamId).path("objectives");
      int deaths = 0;
      int assists = 0;
      int gold = 0;
      for (JsonNode participant : riot.path("participants")) {
        if (participant.path("teamId").asInt() == riotTeamId) {
          deaths += requiredInt(participant, "deaths");
          assists += requiredInt(participant, "assists");
          gold += requiredInt(participant, "goldEarned");
        }
      }
      int elemental = dragons.elemental.getOrDefault(riotTeamId, 0);
      int elder = dragons.elder.getOrDefault(riotTeamId, 0);
      if (elemental + elder != objectives.path("dragon").path("kills").asInt()) {
        warn(
            "Game %s team %d: timeline has %d dragons, Riot objectives say %d"
                .formatted(
                    gameId,
                    riotTeamId,
                    elemental + elder,
                    objectives.path("dragon").path("kills").asInt()));
      }
      Row row = TeamGameStats.TABLE.row();
      row.set(TeamGameStats.GAME_ID, gameId);
      row.set(TeamGameStats.TEAM_ID, team);
      row.set(TeamGameStats.OPPONENT_TEAM_ID, opponent);
      row.set(TeamGameStats.SIDE, riotTeamId == 100 ? "blue" : "red");
      row.set(TeamGameStats.WIN, riotTeam(riot, riotTeamId).path("win").asBoolean());
      row.set(TeamGameStats.KILLS, objectives.path("champion").path("kills").asInt());
      row.set(TeamGameStats.DEATHS, deaths);
      row.set(TeamGameStats.ASSISTS, assists);
      row.set(TeamGameStats.GOLD, gold);
      row.set(TeamGameStats.TOWERS, objectives.path("tower").path("kills").asInt());
      row.set(TeamGameStats.INHIBITORS, objectives.path("inhibitor").path("kills").asInt());
      row.set(TeamGameStats.DRAGONS, elemental);
      row.set(TeamGameStats.ELDER_DRAGONS, elder);
      row.set(TeamGameStats.DRAGON_SOUL, dragons.soulTeam == riotTeamId ? dragons.soulName : null);
      row.set(TeamGameStats.BARONS, objectives.path("baron").path("kills").asInt());
      row.set(TeamGameStats.RIFT_HERALDS, objectives.path("riftHerald").path("kills").asInt());
      // NULL before the objective existed: a 0 would answer "none" about a game without it. After
      // that, absent means none (some games of 15.2 have no Atakhan).
      String version = riot.path("gameVersion").asText();
      row.set(
          TeamGameStats.VOID_GRUBS,
          RawSnapshot.VERSION_ORDER.compare(version, FIRST_VOID_GRUB_VERSION) < 0
              ? null
              : objectives.path("horde").path("kills").asInt());
      row.set(
          TeamGameStats.ATAKHANS,
          RawSnapshot.VERSION_ORDER.compare(version, FIRST_ATAKHAN_VERSION) < 0
              ? null
              : objectives.path("atakhan").path("kills").asInt());
      row.set(TeamGameStats.FIRST_BLOOD, objectives.path("champion").path("first").asBoolean());
      row.set(TeamGameStats.FIRST_TOWER, objectives.path("tower").path("first").asBoolean());
      row.set(TeamGameStats.FIRST_DRAGON, objectives.path("dragon").path("first").asBoolean());
      row.set(TeamGameStats.FIRST_BARON, objectives.path("baron").path("first").asBoolean());
      row.set(
          TeamGameStats.FIRST_INHIBITOR, objectives.path("inhibitor").path("first").asBoolean());
      return row;
    }

    /**
     * The Riot participant of a scoreboard line: the one on that side with that champion. Riot
     * lists a team from top to support, except in a few games (5 of 2019 and 2020).
     */
    private JsonNode participantOf(Map<String, String> player, JsonNode participants) {
      int riotTeam = Integer.parseInt(player.get("Side")) * 100;
      Integer champion = championIdByName(player.get("Champion"));
      List<String> team = new ArrayList<>();
      for (JsonNode participant : participants) {
        if (participant.path("teamId").asInt() == riotTeam) {
          int id = requiredInt(participant, "championId");
          if (champion.equals(id)) {
            return participant;
          }
          Row other = champions.get(id);
          team.add(other == null ? "champion " + id : other.get(Champions.NAME));
        }
      }
      throw new IllegalStateException(
          "Leaguepedia has %s with %s (%s), but Riot has that team with %s"
              .formatted(player.get("Link"), player.get("Champion"), player.get("Role"), team));
    }

    private Row playerRow(
        String gameId,
        Map<String, String> player,
        JsonNode participants,
        JsonNode p,
        int team,
        int opponent) {
      int championId = requiredInt(p, "championId");
      Row champion = champions.get(championId);
      if (champion == null) {
        throw new IllegalStateException("Unknown champion id " + championId);
      }
      String championName = champion.get(Champions.NAME);
      JsonNode challenges = p.path("challenges");
      JsonNode styles = p.path("perks").path("styles");
      List<Integer> inventory = new ArrayList<>();
      for (int slot = 0; slot <= 5; slot++) {
        int item = requiredInt(p, "item" + slot);
        if (item != 0) {
          inventory.add(item);
        }
      }
      Row row = PlayerGameStats.TABLE.row();
      row.set(PlayerGameStats.GAME_ID, gameId);
      row.set(PlayerGameStats.PLAYER_ID, playerIdByLink.get(player.get("Link")));
      row.set(PlayerGameStats.TEAM_ID, team);
      row.set(PlayerGameStats.OPPONENT_TEAM_ID, opponent);
      row.set(PlayerGameStats.ROLE, role(player.get("Role")));
      row.set(PlayerGameStats.SIDE, "1".equals(player.get("Side")) ? "blue" : "red");
      row.set(PlayerGameStats.WIN, p.path("win").asBoolean());
      row.set(PlayerGameStats.CHAMPION_ID, championId);
      row.set(PlayerGameStats.CHAMPION, championName);
      row.set(PlayerGameStats.KILLS, requiredInt(p, "kills"));
      row.set(PlayerGameStats.DEATHS, requiredInt(p, "deaths"));
      row.set(PlayerGameStats.ASSISTS, requiredInt(p, "assists"));
      row.set(PlayerGameStats.GOLD, requiredInt(p, "goldEarned"));
      row.set(PlayerGameStats.GOLD_SPENT, requiredInt(p, "goldSpent"));
      row.set(
          PlayerGameStats.CS,
          requiredInt(p, "totalMinionsKilled") + requiredInt(p, "neutralMinionsKilled"));
      row.set(PlayerGameStats.JUNGLE_CS, requiredInt(p, "neutralMinionsKilled"));
      row.set(PlayerGameStats.CHAMPION_LEVEL, requiredInt(p, "champLevel"));
      row.set(PlayerGameStats.DAMAGE_TO_CHAMPIONS, requiredInt(p, "totalDamageDealtToChampions"));
      row.set(
          PlayerGameStats.PHYSICAL_DAMAGE_TO_CHAMPIONS,
          requiredInt(p, "physicalDamageDealtToChampions"));
      row.set(
          PlayerGameStats.MAGIC_DAMAGE_TO_CHAMPIONS, requiredInt(p, "magicDamageDealtToChampions"));
      row.set(
          PlayerGameStats.TRUE_DAMAGE_TO_CHAMPIONS, requiredInt(p, "trueDamageDealtToChampions"));
      row.set(PlayerGameStats.TOTAL_DAMAGE, requiredInt(p, "totalDamageDealt"));
      row.set(PlayerGameStats.DAMAGE_TAKEN, requiredInt(p, "totalDamageTaken"));
      row.set(PlayerGameStats.DAMAGE_MITIGATED, requiredInt(p, "damageSelfMitigated"));
      row.set(PlayerGameStats.DAMAGE_TO_TOWERS, requiredInt(p, "damageDealtToTurrets"));
      row.set(PlayerGameStats.DAMAGE_TO_OBJECTIVES, requiredInt(p, "damageDealtToObjectives"));
      row.set(PlayerGameStats.HEALING, requiredInt(p, "totalHeal"));
      row.set(PlayerGameStats.ALLY_HEALING, intOrNull(p, "totalHealsOnTeammates"));
      row.set(PlayerGameStats.ALLY_SHIELDING, intOrNull(p, "totalDamageShieldedOnTeammates"));
      row.set(PlayerGameStats.CC_TIME_SECONDS, requiredInt(p, "timeCCingOthers"));
      row.set(PlayerGameStats.VISION_SCORE, requiredInt(p, "visionScore"));
      row.set(PlayerGameStats.WARDS_PLACED, requiredInt(p, "wardsPlaced"));
      row.set(PlayerGameStats.WARDS_KILLED, requiredInt(p, "wardsKilled"));
      row.set(PlayerGameStats.CONTROL_WARDS_BOUGHT, requiredInt(p, "visionWardsBoughtInGame"));
      row.set(PlayerGameStats.DOUBLE_KILLS, requiredInt(p, "doubleKills"));
      row.set(PlayerGameStats.TRIPLE_KILLS, requiredInt(p, "tripleKills"));
      row.set(PlayerGameStats.QUADRA_KILLS, requiredInt(p, "quadraKills"));
      row.set(PlayerGameStats.PENTA_KILLS, requiredInt(p, "pentaKills"));
      row.set(PlayerGameStats.LARGEST_KILLING_SPREE, requiredInt(p, "largestKillingSpree"));
      row.set(PlayerGameStats.SOLO_KILLS, optionalInt(challenges, "soloKills"));
      row.set(PlayerGameStats.FIRST_BLOOD_KILL, requiredBoolean(p, "firstBloodKill"));
      row.set(PlayerGameStats.FIRST_BLOOD_ASSIST, requiredBoolean(p, "firstBloodAssist"));
      row.set(PlayerGameStats.FIRST_TOWER_KILL, requiredBoolean(p, "firstTowerKill"));
      row.set(PlayerGameStats.FIRST_TOWER_ASSIST, requiredBoolean(p, "firstTowerAssist"));
      row.set(PlayerGameStats.TURRET_KILLS, requiredInt(p, "turretKills"));
      row.set(PlayerGameStats.TURRET_PLATES, optionalInt(challenges, "turretPlatesTaken"));
      row.set(PlayerGameStats.OBJECTIVES_STOLEN, intOrNull(p, "objectivesStolen"));
      row.set(PlayerGameStats.KILL_PARTICIPATION, killParticipation(p, participants));
      row.set(
          PlayerGameStats.MAX_CS_ADVANTAGE,
          optionalInt(challenges, "maxCsAdvantageOnLaneOpponent"));
      row.set(PlayerGameStats.TIME_DEAD_SECONDS, intOrNull(p, "totalTimeSpentDead"));
      row.set(PlayerGameStats.ITEMS, inventory);
      int trinket = requiredInt(p, "item6");
      row.set(PlayerGameStats.TRINKET, trinket == 0 ? null : trinket);
      row.set(
          PlayerGameStats.KEYSTONE,
          runes.get(styles.path(0).path("selections").path(0).path("perk").asInt()));
      row.set(PlayerGameStats.RUNE_TREE, runes.get(styles.path(0).path("style").asInt()));
      row.set(PlayerGameStats.SECONDARY_RUNE_TREE, runes.get(styles.path(1).path("style").asInt()));
      String spells = blankToNull(player.get("SummonerSpells"));
      row.set(
          PlayerGameStats.SUMMONER_SPELLS,
          spells == null
              ? null
              : Arrays.stream(spells.split(",")).map(spell -> spell.strip()).toList());
      return row;
    }

    /**
     * The player's kills and assists over the team's kills. Riot's own challenges.killParticipation
     * is missing before patch 12.3 and wrong from 12.3 to 12.14 (it divides by the opponents'
     * kills, up to 2.0); everywhere else it is this number.
     */
    private static double killParticipation(JsonNode player, JsonNode participants) {
      int teamKills = 0;
      for (JsonNode other : participants) {
        if (other.path("teamId").asInt() == player.path("teamId").asInt()) {
          teamKills += requiredInt(other, "kills");
        }
      }
      int own = requiredInt(player, "kills") + requiredInt(player, "assists");
      return teamKills == 0 ? 0 : (double) own / teamKills;
    }

    private void warn(String message) {
      warnings++;
      log.warn(message);
    }
  }

  /** Dragon kills from the timeline, split into elemental and Elder, plus who got the soul. */
  private record Dragons(
      Map<Integer, Integer> elemental, Map<Integer, Integer> elder, int soulTeam, String soulName) {

    /**
     * The soul goes to the first team with four elemental dragons, of that dragon's type: from the
     * third dragon on they are all of one type. DRAGON_SOUL_GIVEN always agrees when it is there
     * (581 games; 11 games of 2022 to 2026 lack it), and its teamId is usually 0.
     */
    static Dragons from(JsonNode timeline, String gameVersion) {
      Map<Integer, Integer> elemental = new HashMap<>();
      Map<Integer, Integer> elder = new HashMap<>();
      boolean soulsExist = RawSnapshot.VERSION_ORDER.compare(gameVersion, FIRST_SOUL_VERSION) >= 0;
      int soulTeam = 0;
      String soulName = null;
      for (JsonNode frame : timeline.path("frames")) {
        for (JsonNode event : frame.path("events")) {
          if ("ELITE_MONSTER_KILL".equals(event.path("type").asText())
              && "DRAGON".equals(event.path("monsterType").asText())) {
            int team = event.path("killerTeamId").asInt();
            String type = event.path("monsterSubType").asText();
            if ("ELDER_DRAGON".equals(type)) {
              elder.merge(team, 1, (a, b) -> a + b);
            } else if (elemental.merge(team, 1, (a, b) -> a + b) == 4
                && soulTeam == 0
                && soulsExist) {
              soulTeam = team;
              soulName = TimelineRows.dragon(type);
            }
          }
        }
      }
      return new Dragons(elemental, elder, soulTeam, soulName);
    }
  }

  private static JsonNode riotTeam(JsonNode riot, int teamId) {
    for (JsonNode team : riot.path("teams")) {
      if (team.path("teamId").asInt() == teamId) {
        return team;
      }
    }
    throw new IllegalStateException("Riot JSON has no team " + teamId);
  }

  /**
   * What a question may call a team: its name then, its club's name now, so "Vorax" and "Liberty"
   * both find the games of Vorax, their short names ("vks") and what fans call it. Already in
   * lower-case letters and digits, like the texts the prompt asks for: the model compares it with a
   * plain LIKE. The "Ø" is there as "o" and left out ("los ls"), the two ways a question may be
   * read, and a name with accents is there with them too: the model sometimes keeps them.
   */
  static String allNames(List<String> names) {
    return names.stream()
        .map(Transformer::lower)
        .flatMap(text ->
            Stream.of(
                plainLetters(text.replace('ø', 'o')),
                plainLetters(text),
                Normalizer.normalize(text, Normalizer.Form.NFC).replaceAll("[^\\p{L}0-9]", "")))
        .filter(text -> !text.isEmpty())
        .distinct()
        .collect(Collectors.joining(" "));
  }

  private static String plainLetters(String text) {
    return Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("[^a-z0-9]", "");
  }

  static String role(String leaguepediaRole) {
    String role = ROLES.get(leaguepediaRole);
    if (role == null) {
      throw new IllegalStateException("Unknown role " + leaguepediaRole);
    }
    return role;
  }

  static int requiredInt(JsonNode node, String field) {
    JsonNode value = node.path(field);
    if (!value.isNumber()) {
      throw new IllegalStateException("Missing numeric field " + field);
    }
    if (!value.canConvertToInt()) {
      throw new IllegalStateException("Number out of range in " + field + ": " + value);
    }
    return value.asInt();
  }

  /** A number {@link MatchV4} may mark as unknown (JSON null); a missing field still throws. */
  static Integer intOrNull(JsonNode node, String field) {
    return node.path(field).isNull() ? null : Integer.valueOf(requiredInt(node, field));
  }

  private static Integer optionalInt(JsonNode node, String field) {
    JsonNode value = node.path(field);
    return value.isNumber() ? value.asInt() : null;
  }

  private static boolean requiredBoolean(JsonNode node, String field) {
    JsonNode value = node.path(field);
    if (!value.isBoolean()) {
      throw new IllegalStateException("Missing boolean field " + field);
    }
    return value.asBoolean();
  }

  private static <V> V required(Map<String, V> map, String key, String what) {
    V value = map.get(key);
    if (value == null) {
      throw new IllegalStateException("Missing " + what + " for " + key);
    }
    return value;
  }

  private static Map<String, Map<String, String>> index(
      List<Map<String, String>> rows, String key) {
    return rows.stream()
        .collect(Collectors.toMap(row -> row.get(key), Function.identity(), (a, b) -> a));
  }

  private static Integer parseIntOrNull(String value) {
    return value == null || value.isBlank() ? null : Integer.valueOf(value.strip());
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }

  private static String lower(String value) {
    return value == null ? "" : value.toLowerCase(Locale.ROOT);
  }

  /**
   * Compares champion names across sources: "K'Sante" = "KSante", "FiddleSticks" = "Fiddlesticks".
   */
  private static String letters(String value) {
    return lower(value).replaceAll("[^a-z]", "");
  }

  /** Leaguepedia times look like "2025-01-25 17:00:00" (UTC). */
  static LocalDateTime utcTime(String text) {
    return LocalDateTime.parse(text.strip().replace(' ', 'T'));
  }

  static String unescapeHtml(String value) {
    if (value == null) {
      return null;
    }
    return value
        .replace("&nbsp;", " ")
        .replace("&#39;", "'")
        .replace("&quot;", "\"")
        .replace("&amp;", "&");
  }
}
