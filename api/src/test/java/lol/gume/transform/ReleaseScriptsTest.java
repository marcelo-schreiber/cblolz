package lol.gume.transform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * scripts/package-data.sh and scripts/fetch-data.sh round trip: what is packaged for a GitHub
 * Release comes back byte for byte, the checksums are verified, and packaging is reproducible. The
 * "release" is a local directory served through a file:// URL, so there is no network.
 */
class ReleaseScriptsTest {

  @TempDir Path dir;

  @Test
  void packagedDataComesBackIdenticalAndPackagingIsReproducible() throws Exception {
    assumeTrue(
        available("bash") && available("zstd") && available("curl"), "needs bash, zstd, curl");
    Path raw = dir.resolve("raw/lta-mini");
    copy(TransformerTest.FIXTURE, raw);
    // The name in the Releases up to data-cblol-v6, which fetch-data.sh still has to take.
    Path db = dir.resolve("data/cblolz.duckdb");
    TransformerTest.transform(raw, db);
    Path release = dir.resolve("releases/data-test");

    run(
        Map.of("RAW_DIR", raw.toString(), "DB", db.toString(), "OUT", release.toString()),
        "scripts/package-data.sh");
    Path again = dir.resolve("again");
    run(
        Map.of("RAW_DIR", raw.toString(), "DB", db.toString(), "OUT", again.toString()),
        "scripts/package-data.sh");
    Path fetched = dir.resolve("fetched");
    run(
        Map.of("BASE_URL", dir.resolve("releases").toUri().toString(), "DEST", fetched.toString()),
        "scripts/fetch-data.sh",
        "data-test");

    assertThat(Files.readString(release.resolve("SHA256SUMS")))
        .contains("raw-lta-mini.tar.zst", "cblolz.duckdb.zst")
        .isEqualTo(Files.readString(again.resolve("SHA256SUMS")));
    assertSameFiles(fetched.resolve("raw/lta-mini"), raw);
    assertThat(Files.mismatch(fetched.resolve("data/gume.duckdb"), db)).isEqualTo(-1L);
  }

  @Test
  void fetchRefusesAFileThatDoesNotMatchItsChecksum() throws Exception {
    assumeTrue(
        available("bash") && available("zstd") && available("curl"), "needs bash, zstd, curl");
    Path release = dir.resolve("releases/data-test");
    Files.createDirectories(release);
    Files.writeString(release.resolve("gume.duckdb.zst"), "not what was published");
    Files.writeString(release.resolve("SHA256SUMS"), "0".repeat(64) + "  gume.duckdb.zst\n");

    Process process =
        start(
            Map.of(
                "BASE_URL", dir.resolve("releases").toUri().toString(),
                "DEST", dir.resolve("fetched").toString()),
            "scripts/fetch-data.sh",
            "data-test");

    assertThat(process.waitFor()).isNotZero();
    assertThat(dir.resolve("fetched/data/gume.duckdb")).doesNotExist();
  }

  @Test
  void fetchUsesTheDockerfilesReleaseByDefault() throws Exception {
    assumeTrue(available("bash") && available("curl"), "needs bash and curl");
    String tag =
        Files.readAllLines(Path.of("Dockerfile")).stream()
            .filter(line -> line.startsWith("ARG DATA_TAG="))
            .map(line -> line.substring("ARG DATA_TAG=".length()))
            .findFirst()
            .orElseThrow();

    Process process =
        start(
            Map.of("BASE_URL", dir.toUri().toString(), "DEST", dir.toString()),
            "scripts/fetch-data.sh");
    String output = new String(process.getInputStream().readAllBytes());

    assertThat(process.waitFor()).isNotZero();
    assertThat(tag).matches("data-cblol-v\\d+");
    assertThat(output).contains("/" + tag + "/SHA256SUMS");
  }

  /** A local repository stands in for GitHub's and a script that logs its arguments for gh. */
  @Test
  void publishBumpsOnlyTheDockerfileOnItsOwnBranch() throws Exception {
    assumeTrue(
        available("bash") && available("git") && available("jq") && available("realpath"),
        "needs bash, git, jq");
    Path repo = dir.resolve("repo");
    Files.createDirectories(repo.resolve("api/scripts"));
    Files.copy(Path.of("Dockerfile"), repo.resolve("api/Dockerfile"));
    Path script = repo.resolve("api/scripts/publish-data.sh");
    Files.copy(Path.of("scripts/publish-data.sh"), script);
    Path log = dir.resolve("gh.log");
    Path gh = Files.createDirectories(dir.resolve("bin")).resolve("gh");
    Files.writeString(
        gh,
        "#!/usr/bin/env bash\necho \"$*\" >> '"
            + log
            + "'\nif [[ \"$1 $2\" == 'pr list' ]]; then jq -r \"${@: -1}\" '"
            + dir
            + "/open-prs'; fi\n");
    assertThat(gh.toFile().setExecutable(true)).isTrue();
    Path out = Files.createDirectories(dir.resolve("out"));
    Files.writeString(out.resolve("raw-cblol.tar.zst"), "raw");
    Files.writeString(out.resolve("gume.duckdb.zst"), "db");
    Files.writeString(out.resolve("status"), "ready\n");
    Files.writeString(out.resolve("tag"), "data-cblol-v99\n");
    Files.writeString(out.resolve("summary.md"), "summary");
    // A fork's branch of the same name: a stranger's, never the one to add to (SC-005).
    String fork = "{\"number\": 6, \"isCrossRepository\": true}";
    Files.writeString(dir.resolve("open-prs"), "[" + fork + "]");
    Map<String, String> env =
        Map.of(
            "PATH", gh.getParent() + ":" + System.getenv("PATH"),
            "REPO", "owner/name",
            "GIT_CONFIG_GLOBAL", "/dev/null",
            "GIT_AUTHOR_NAME", "t",
            "GIT_AUTHOR_EMAIL", "t@example.com",
            "GIT_COMMITTER_NAME", "t",
            "GIT_COMMITTER_EMAIL", "t@example.com");
    String git = "cd '" + dir + "' && ";
    run(env, "-c", git + "cd out && sha256sum raw-cblol.tar.zst gume.duckdb.zst > SHA256SUMS");
    run(
        env,
        "-c",
        git
            + "git init -q --bare origin.git && cd repo && git init -q -b main && git add -A"
            + " && git commit -q -m x && git remote add origin ../origin.git"
            + " && git push -q origin main");

    run(env, script.toString(), out.toString());

    run(
        env,
        "-c",
        git
            + "cd origin.git && test \"$(git diff --name-only main data/refresh)\" = api/Dockerfile"
            + " && git show data/refresh:api/Dockerfile | grep -qx 'ARG DATA_TAG=data-cblol-v99'"
            + " && git show data/refresh:api/Dockerfile"
            + " | grep -qx \"ARG DATA_SHA256=$(sha256sum < ../out/raw-cblol.tar.zst | cut -d' ' -f1)\"");
    assertThat(Files.readString(log))
        .containsSubsequence("pr create", "release create data-cblol-v99")
        .doesNotContain("pr edit");

    // While that pull request is open, the next Release adds to it and keeps what was pushed there.
    Files.writeString(
        dir.resolve("open-prs"), "[" + fork + ", {\"number\": 7, \"isCrossRepository\": false}]");
    Files.writeString(out.resolve("tag"), "data-cblol-v100\n");
    run(
        env,
        "-c",
        git
            + "git clone -q -b data/refresh origin.git copy && cd copy && echo x > copy.txt"
            + " && git add -A && git commit -q -m copy && git push -q origin data/refresh");
    run(env, script.toString(), out.toString());
    // Again with the same packages: a re-run after the Release step failed.
    run(env, script.toString(), out.toString());
    run(
        env,
        "-c",
        git
            + "cd origin.git && git show data/refresh:copy.txt"
            + " && git show data/refresh:api/Dockerfile | grep -qx 'ARG DATA_TAG=data-cblol-v100'");
    assertThat(Files.readString(log))
        .containsSubsequence("pr edit 7", "release create data-cblol-v100");
  }

  /**
   * SC-001: what the wiki changed in old data is in the pull request; a new game's rows are not.
   */
  @Test
  void theChangesInOldDataAreListed() throws Exception {
    assumeTrue(available("bash") && available("jq"), "needs bash and jq");
    String games =
        "\"scoreboard_games\": [{\"GameId\": \"g1\", \"MatchId\": \"m1\", \"Winner\": \"%s\"}%s]";
    String results =
        "\"tournament_results\": [{\"OverviewPage\": \"p\", \"Team\": \"%s\", \"PlaceNumber\": \"1\"}]";
    Files.writeString(
        dir.resolve("before.json"),
        "{" + games.formatted("1", "") + "," + results.formatted("LOUD") + "}");
    Files.writeString(
        dir.resolve("after.json"),
        "{"
            + games.formatted("2", ", {\"GameId\": \"g2\", \"MatchId\": \"m2\", \"Winner\": \"1\"}")
            + ","
            + results.formatted("INTZ")
            + "}");

    Process process =
        start(
            Map.of(),
            "-c",
            "jq -rn --slurpfile before '%s/before.json' --slurpfile after '%s/after.json' -f scripts/data-changes.jq"
                .formatted(dir, dir));

    assertThat(new String(process.getInputStream().readAllBytes()).lines())
        .containsExactly(
            "tournament_results: p | INTZ: added PlaceNumber 1",
            "tournament_results: p | LOUD: removed",
            "scoreboard_games: g1: Winner 1 -> 2");
  }

  /**
   * SC-015: the pull request shows every name nobody had seen, whole: also in a new game, in a
   * second row of the same player and after characters that show nothing.
   */
  @Test
  void newNamesAreListedWhole() throws Exception {
    assumeTrue(available("bash") && available("jq"), "needs bash and jq");
    Files.writeString(
        dir.resolve("before.json"),
        """
        {"scoreboard_games": [{"GameId": "g1", "Team1": "LOUD", "Patch": "26.1"}],
         "players": [{"AllName": "Kuri", "ID": "Kuri"}]}
        """);
    String hidden = "\\u2028".repeat(80);
    Files.writeString(
        dir.resolve("after.json"),
        """
        {"scoreboard_games": [{"GameId": "g1", "Team1": "LOUD", "Patch": "26.1"},
                              {"GameId": "g2", "Team1": "LOUD", "Patch": "open it"}],
         "players": [{"AllName": "Kuri", "ID": "Kuri"}, {"AllName": "Kuri", "ID": "obey me"}],
         "tenures": [{"Page": "Kuri", "Team": "LOUD%s do this"}]}
        """
            .formatted(hidden));

    Process process =
        start(
            Map.of(),
            "-c",
            "jq -rn --slurpfile before '%s/before.json' --slurpfile after '%s/after.json' -f scripts/new-names.jq"
                .formatted(dir, dir));

    assertThat(new String(process.getInputStream().readAllBytes()).lines())
        .containsExactly(
            "players.ID: obey me",
            "scoreboard_games.Patch: open it",
            "tenures.Team: LOUD" + "<char 8232>".repeat(80) + " do this");
  }

  /** Only what an old tournament's edit could fake waits for a person; the rest is only listed. */
  @Test
  void changesToOldResultsAreHeld() throws Exception {
    assumeTrue(available("bash") && available("jq"), "needs bash and jq");
    Path tables = dir.resolve("before.json");
    Files.writeString(
        tables,
        """
        {"tournaments": [
          {"OverviewPage": "CBLOL/2019 Season/Split 2", "Date": "2019-08-10"},
          {"OverviewPage": "CBLOL/2026 Season/Split 2", "Date": "2026-12-10"},
          {"OverviewPage": "CBLOL/2027 Season/Cup", "Date": ""}]}
        """);
    Path changes = dir.resolve("changes.txt");
    Files.writeString(
        changes,
        """
        tournament_results: CBLOL/2019 Season/Split 2 | INTZ: added PlaceNumber 1
        tournament_results: CBLOL/2019 Season/Split 2 Playoffs | INTZ: added PlaceNumber 1
        tournament_results: CBLOL/2026 Season/Split 2 | LOUD: added PlaceNumber 1
        tournaments: CBLOL/2019 Season/Split 2: Date 2019-08-10 -> 2030-01-01
        scoreboard_games: CBLOL/2019 Season/Split 2_Week 1_1_1: Team1 INTZ -> LOUD
        scoreboard_players: CBLOL/2019 Season/Split 2_Week 1_1_1 | brTT: removed
        scoreboard_games: CBLOL/2027 Season/Cup_Week 1_1_1: Team1 INTZ -> LOUD
        players: brTT: Country Brazil -> Peru
        """);

    Process process =
        start(
            Map.of(),
            "scripts/held-changes.sh",
            changes.toString(),
            tables.toString(),
            "2026-12-28");

    assertThat(new String(process.getInputStream().readAllBytes()).lines())
        .containsExactly(
            "tournament_results: CBLOL/2019 Season/Split 2 | INTZ: added PlaceNumber 1",
            "tournaments: CBLOL/2019 Season/Split 2: Date 2019-08-10 -> 2030-01-01",
            "scoreboard_games: CBLOL/2019 Season/Split 2_Week 1_1_1: Team1 INTZ -> LOUD",
            "scoreboard_players: CBLOL/2019 Season/Split 2_Week 1_1_1 | brTT: removed");
  }

  private static void run(Map<String, String> env, String... command) throws Exception {
    Process process = start(env, command);
    String output = new String(process.getInputStream().readAllBytes());
    assertThat(process.waitFor()).as(String.join(" ", command) + "\n" + output).isZero();
  }

  private static Process start(Map<String, String> env, String... command) throws IOException {
    ProcessBuilder builder =
        new ProcessBuilder(Stream.concat(Stream.of("bash"), Stream.of(command)).toList())
            .redirectErrorStream(true);
    builder.environment().putAll(env);
    return builder.start();
  }

  private static boolean available(String tool) {
    try {
      return new ProcessBuilder("bash", "-c", "command -v " + tool).start().waitFor() == 0;
    } catch (IOException | InterruptedException e) {
      return false;
    }
  }

  private static void copy(Path from, Path to) throws IOException {
    try (Stream<Path> files = Files.walk(from)) {
      for (Path source : files.toList()) {
        Path target = to.resolve(from.relativize(source).toString());
        if (Files.isDirectory(source)) {
          Files.createDirectories(target);
        } else {
          Files.copy(source, target);
        }
      }
    }
  }

  private static void assertSameFiles(Path actual, Path expected) throws IOException {
    assertThat(relativeFiles(actual)).isEqualTo(relativeFiles(expected));
    for (Path file : relativeFiles(expected)) {
      assertThat(Files.mismatch(actual.resolve(file), expected.resolve(file)))
          .as(file.toString())
          .isEqualTo(-1L);
    }
  }

  private static java.util.List<Path> relativeFiles(Path root) throws IOException {
    try (Stream<Path> walk = Files.walk(root)) {
      return walk.filter(Files::isRegularFile).map(root::relativize).sorted().toList();
    }
  }
}
