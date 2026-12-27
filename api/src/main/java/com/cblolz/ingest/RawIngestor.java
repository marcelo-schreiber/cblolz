package com.cblolz.ingest;

import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.StandardCopyOption.ATOMIC_MOVE;
import static java.nio.file.StandardCopyOption.REPLACE_EXISTING;

import com.cblolz.RawFiles;
import com.cblolz.ingest.IngestQueries.NamedQuery;
import com.cblolz.leaguepedia.LeaguepediaClient;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Downloads a raw snapshot of the configured tournaments into {@code ingest.output-dir}:
 *
 * <pre>
 * cargo/&lt;table&gt;.json             rows of each Cargo query, as returned
 * games/&lt;id&gt;.json.gz             Riot match-v5 JSON per game   (id = LOLTMNT01_191597)
 * timelines/&lt;id&gt;.json.gz         Riot match-v5 timeline per game
 * ddragon/&lt;version&gt;/&lt;lang&gt;/*.json  Data Dragon files for every patch played
 * manifest.json                    counts, versions and anything missing
 * </pre>
 *
 * Every Leaguepedia response is cached by {@link LeaguepediaClient}, so an interrupted run can
 * simply be started again. Games, timelines and Data Dragon files already in the snapshot are kept,
 * not downloaded again (delete a file to fetch it anew), so refreshing a Release's snapshot only
 * downloads the new games. The raw snapshot is the project's source of truth.
 */
public final class RawIngestor {

  private static final Logger log = LoggerFactory.getLogger(RawIngestor.class);
  private static final int PAGES_PER_WRITE = 10;
  private static final int MAX_RENAME_ROUNDS = 10;
  static final int VALUES_PER_QUERY = 50;
  private static final Comparator<Map<String, String>> RENAME_ORDER =
      Comparator.<Map<String, String>, String>comparing(r -> Objects.toString(r.get("Date"), ""))
          .thenComparing(r -> Objects.toString(r.get("OriginalName"), ""))
          .thenComparing(r -> Objects.toString(r.get("NewName"), ""));

  private final LeaguepediaClient leaguepedia;
  private final DataDragonClient dataDragon;
  private final ObjectMapper json;
  private final IngestProperties properties;
  private final Clock clock;

  public RawIngestor(
      LeaguepediaClient leaguepedia,
      DataDragonClient dataDragon,
      ObjectMapper json,
      IngestProperties properties,
      Clock clock) {
    this.leaguepedia = leaguepedia;
    this.dataDragon = dataDragon;
    this.json = json;
    this.properties = properties;
    this.clock = clock;
  }

  /** Report of one run; also written as manifest.json. */
  public record Report(
      String fetchedAt,
      List<String> tournaments,
      Map<String, Integer> cargoRows,
      int games,
      int timelines,
      List<String> missingPages,
      List<String> ddragonVersions,
      List<String> unmatchedGameVersions,
      int sampleGamesPerTab,
      List<String> incomplete) {}

  /** Whether the scoreboards have a game that the snapshot in the output directory lacks. */
  public boolean hasNewGames() {
    Path current = properties.outputDir().resolve("cargo").resolve("scoreboard_games.json");
    if (!Files.isRegularFile(current)) {
      return true;
    }
    TreeSet<String> known;
    try {
      known = names(json.readValue(current.toFile(), new TypeReference<>() {}), "GameId");
    } catch (IOException e) {
      throw new UncheckedIOException("Unreadable " + current, e);
    }
    NamedQuery games =
        IngestQueries.forTournaments(properties.tournaments()).stream()
            .filter(query -> query.name().equals("scoreboard_games"))
            .findFirst()
            .orElseThrow();
    TreeSet<String> found = names(leaguepedia.cargoQuery(games.query()), "GameId");
    found.removeAll(known);
    log.info("{} new games since the snapshot: {}", found.size(), found);
    return !found.isEmpty();
  }

  public Report run() {
    Path out = properties.outputDir();
    log.info("Ingesting {} into {}", properties.tournaments(), out.toAbsolutePath());

    Map<String, List<Map<String, String>>> cargo = new LinkedHashMap<>();
    for (NamedQuery query : IngestQueries.forTournaments(properties.tournaments())) {
      cargo.put(query.name(), leaguepedia.cargoQuery(query.query()));
    }
    if (properties.sampleGamesPerTab() > 0) {
      cargo = IngestSample.keep(cargo, properties.sampleGamesPerTab());
      log.info(
          "Sample: the first {} games of each tournament page and tab",
          properties.sampleGamesPerTab());
    }
    cargo.forEach(this::writeCargo);
    TreeSet<String> teamPages = new TreeSet<>();
    for (Map<String, String> game : cargo.get("scoreboard_games")) {
      Optional.ofNullable(game.get("Team1")).ifPresent(teamPages::add);
      Optional.ofNullable(game.get("Team2")).ifPresent(teamPages::add);
    }
    TreeSet<String> playerLinks = new TreeSet<>();
    for (Map<String, String> player : cargo.get("scoreboard_players")) {
      Optional.ofNullable(player.get("Link")).ifPresent(playerLinks::add);
    }
    cargo.put("players", fetchInChunks("players", playerLinks, IngestQueries::players));
    TreeSet<String> playerPages = names(cargo.get("players"), "OverviewPage");
    cargo.put("tenures", fetchInChunks("tenures", playerPages, IngestQueries::tenures));

    // Results, awards and tenures may name a team as no scoreboard does: they need redirects too.
    TreeSet<String> namedTeams = new TreeSet<>(teamPages);
    for (String table : List.of("tournament_results", "awards", "tenures")) {
      namedTeams.addAll(names(cargo.get(table), "Team"));
    }
    cargo.put(
        "team_redirects",
        fetchInChunks("team_redirects", namedTeams, IngestQueries::teamRedirects));
    // Only the teams that played need an infobox.
    TreeSet<String> pageNames = new TreeSet<>();
    for (Map<String, String> redirect : cargo.get("team_redirects")) {
      Optional.ofNullable(redirect.get("Page")).ifPresent(namedTeams::add);
      if (teamPages.stream().anyMatch(team -> team.equalsIgnoreCase(redirect.get("AllName")))) {
        Optional.ofNullable(redirect.get("Page")).ifPresent(pageNames::add);
      }
    }
    teamPages.addAll(pageNames);
    cargo.put("teams", fetchInChunks("teams", teamPages, IngestQueries::teams));
    cargo.put("team_renames", fetchTeamRenames(namedTeams, cargo.get("teams")));

    List<String> missing = new ArrayList<>();
    TreeSet<String> gameVersions = new TreeSet<>();
    Map<String, String> statsPages = new LinkedHashMap<>();
    Map<String, String> timelinePages = new LinkedHashMap<>();
    for (Map<String, String> row : cargo.get("postgame_metadata")) {
      String stats = row.get("StatsPage");
      if (stats == null || stats.isBlank()) {
        missing.add("StatsPage for " + row.get("GameId"));
        continue;
      }
      String id = RawFiles.gameId(stats);
      statsPages.put(stats, id);
      String timeline = row.get("TimelinePage");
      if (timeline == null || timeline.isBlank()) {
        missing.add("TimelinePage for " + row.get("GameId"));
      } else if (!timeline.equals(stats + "/Timeline")) {
        throw new IllegalStateException(
            "The timeline of '%s' is on another page: '%s'".formatted(stats, timeline));
      } else {
        timelinePages.put(timeline, id);
      }
    }
    int games =
        downloadPages(
            "games",
            statsPages,
            out.resolve("games"),
            missing,
            content -> gameVersion(content).ifPresent(gameVersions::add));
    int timelines =
        downloadPages("timelines", timelinePages, out.resolve("timelines"), missing, c -> {});

    List<String> unmatched = new ArrayList<>();
    List<String> ddragonVersions = downloadDataDragon(gameVersions, unmatched);

    Map<String, Integer> counts = new LinkedHashMap<>();
    cargo.forEach((name, rows) -> counts.put(name, rows.size()));
    Report report =
        new Report(
            clock.instant().toString(),
            properties.tournaments(),
            counts,
            games,
            timelines,
            missing,
            ddragonVersions,
            unmatched,
            properties.sampleGamesPerTab(),
            // A sample leaves games out on purpose.
            properties.sampleGamesPerTab() > 0
                ? List.of()
                : Completeness.gaps(cargo, clock.instant()));
    writeText(out.resolve("manifest.json"), pretty(report));
    log.info(
        "Done: {} games, {} timelines, cargo rows {}, Data Dragon {}, missing {}",
        games,
        timelines,
        counts,
        ddragonVersions,
        missing.size());
    return report;
  }

  private void writeCargo(String name, List<Map<String, String>> rows) {
    writeText(properties.outputDir().resolve("cargo").resolve(name + ".json"), pretty(rows));
    log.info("Cargo {}: {} rows", name, rows.size());
  }

  /**
   * Runs a query whose WHERE lists values, {@value #VALUES_PER_QUERY} values at a time: Cargo
   * queries go in the URL, and every player of several seasons would not fit in one.
   */
  private List<Map<String, String>> fetchInChunks(
      String name, TreeSet<String> values, Function<List<String>, NamedQuery> query) {
    List<Map<String, String>> rows = new ArrayList<>();
    for (List<String> chunk : chunks(values)) {
      rows.addAll(leaguepedia.cargoQuery(query.apply(chunk).query()));
    }
    writeCargo(name, rows);
    return rows;
  }

  private static List<List<String>> chunks(TreeSet<String> values) {
    List<String> all = new ArrayList<>(values);
    List<List<String>> chunks = new ArrayList<>();
    for (int i = 0; i < all.size(); i += VALUES_PER_QUERY) {
      chunks.add(all.subList(i, Math.min(i + VALUES_PER_QUERY, all.size())));
    }
    return chunks;
  }

  /**
   * TeamRenames rows that connect the teams in the data, followed until no new name shows up, so a
   * chain through a team outside the data (A renamed to X, X renamed to B) still links A and B.
   */
  private List<Map<String, String>> fetchTeamRenames(
      TreeSet<String> teamPages, List<Map<String, String>> teams) {
    TreeSet<String> names = new TreeSet<>(teamPages);
    for (Map<String, String> team : teams) {
      Optional.ofNullable(team.get("Name")).ifPresent(names::add);
    }
    List<Map<String, String>> rows = List.of();
    for (int round = 1; !names.isEmpty(); round++) {
      if (round > MAX_RENAME_ROUNDS) {
        throw new IllegalStateException(
            "TeamRenames kept finding new names after " + MAX_RENAME_ROUNDS + " rounds: " + names);
      }
      Set<Map<String, String>> found = new LinkedHashSet<>();
      for (List<String> chunk : chunks(names)) {
        found.addAll(leaguepedia.cargoQuery(IngestQueries.teamRenames(chunk).query()));
      }
      // A row that names two chunks' teams comes back twice; keep the query's order.
      rows = new ArrayList<>(found);
      rows.sort(RENAME_ORDER);
      int before = names.size();
      for (Map<String, String> row : rows) {
        Optional.ofNullable(row.get("OriginalName")).ifPresent(names::add);
        Optional.ofNullable(row.get("NewName")).ifPresent(names::add);
      }
      if (names.size() == before) {
        log.info("Cargo team_renames: {} rows after {} rounds", rows.size(), round);
        break;
      }
    }
    writeText(properties.outputDir().resolve("cargo").resolve("team_renames.json"), pretty(rows));
    return rows;
  }

  private static TreeSet<String> names(List<Map<String, String>> rows, String field) {
    TreeSet<String> names = new TreeSet<>();
    for (Map<String, String> row : rows) {
      Optional.ofNullable(row.get(field)).filter(v -> !v.isBlank()).ifPresent(names::add);
    }
    return names;
  }

  private interface ContentHook {
    void accept(String content);
  }

  private int downloadPages(
      String label,
      Map<String, String> titleToId,
      Path dir,
      List<String> missing,
      ContentHook hook) {
    List<String> titles = new ArrayList<>();
    int kept = 0;
    for (Map.Entry<String, String> page : titleToId.entrySet()) {
      Path file = dir.resolve(page.getValue() + ".json.gz");
      if (Files.isRegularFile(file)) {
        hook.accept(readGzip(file));
        kept++;
      } else {
        titles.add(page.getKey());
      }
    }
    log.info("{}: {} already in the snapshot, {} to download", label, kept, titles.size());
    int written = kept;
    for (int i = 0; i < titles.size(); i += PAGES_PER_WRITE) {
      List<String> chunk = titles.subList(i, Math.min(i + PAGES_PER_WRITE, titles.size()));
      Map<String, String> contents = leaguepedia.fetchPages(chunk);
      for (String title : chunk) {
        String content = contents.get(title);
        if (content == null) {
          missing.add(title);
          continue;
        }
        writeGzip(dir.resolve(titleToId.get(title) + ".json.gz"), content);
        hook.accept(content);
        written++;
      }
      log.info("{}: {}/{}", label, Math.min(i + PAGES_PER_WRITE, titles.size()), titles.size());
    }
    return written;
  }

  private List<String> downloadDataDragon(TreeSet<String> gameVersions, List<String> unmatched) {
    if (gameVersions.isEmpty()) {
      return List.of();
    }
    List<String> available = dataDragon.versions();
    writeText(
        properties.outputDir().resolve("ddragon").resolve("versions.json"), pretty(available));
    TreeSet<String> selected = new TreeSet<>();
    for (String gameVersion : gameVersions) {
      String[] parts = gameVersion.split("\\.");
      String prefix = parts.length >= 2 ? parts[0] + "." + parts[1] + "." : gameVersion;
      available.stream()
          .filter(v -> v.startsWith(prefix))
          .findFirst()
          .ifPresentOrElse(selected::add, () -> unmatched.add(gameVersion));
    }
    for (String version : selected) {
      for (String language : properties.ddragonLanguages()) {
        for (String file : properties.ddragonFiles()) {
          Path target =
              properties
                  .outputDir()
                  .resolve("ddragon")
                  .resolve(version)
                  .resolve(language)
                  .resolve(file);
          if (!Files.isRegularFile(target)) {
            writeText(target, dataDragon.dataFile(version, language, file));
          }
        }
      }
      log.info("Data Dragon {}: done", version);
    }
    return List.copyOf(selected);
  }

  private Optional<String> gameVersion(String matchJson) {
    try {
      JsonNode version = json.readTree(matchJson).path("gameVersion");
      return version.isTextual() ? Optional.of(version.asText()) : Optional.empty();
    } catch (IOException e) {
      log.warn("Match JSON is not valid JSON: {}", e.toString());
      return Optional.empty();
    }
  }

  private String pretty(Object value) {
    try {
      return json.writerWithDefaultPrettyPrinter().writeValueAsString(value) + "\n";
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static void writeText(Path target, String content) {
    write(target, out -> out.write(content.getBytes(UTF_8)));
  }

  private static void writeGzip(Path target, String content) {
    write(
        target,
        out -> {
          try (OutputStream gzip = new GZIPOutputStream(out)) {
            gzip.write(content.getBytes(UTF_8));
          }
        });
  }

  private static String readGzip(Path file) {
    try (InputStream raw = Files.newInputStream(file);
        InputStream in = new GZIPInputStream(raw)) {
      return new String(in.readAllBytes(), UTF_8);
    } catch (IOException e) {
      throw new UncheckedIOException("Unreadable " + file, e);
    }
  }

  private interface Writer {
    void write(OutputStream out) throws IOException;
  }

  /** Writes to a temp file and moves it into place, so an interrupted run leaves no half file. */
  private static void write(Path target, Writer writer) {
    try {
      Files.createDirectories(target.getParent());
      Path tmp = Files.createTempFile(target.getParent(), target.getFileName().toString(), ".tmp");
      try (OutputStream out = Files.newOutputStream(tmp)) {
        writer.write(out);
      }
      Files.move(tmp, target, REPLACE_EXISTING, ATOMIC_MOVE);
    } catch (IOException e) {
      throw new UncheckedIOException("Could not write " + target, e);
    }
  }
}
