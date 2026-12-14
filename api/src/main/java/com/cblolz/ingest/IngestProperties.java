package com.cblolz.ingest;

import java.net.URI;
import java.nio.file.Path;
import java.util.List;
import java.util.Objects;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * What to snapshot and where. Set in application-ingest.yml.
 *
 * @param sampleGamesPerTab 0 (the default) snapshots every game; N keeps only the first N games of
 *     each tournament page and MatchSchedule tab, a small snapshot that still reaches every stage,
 *     to check a new season end to end before downloading all of it
 */
@ConfigurationProperties(prefix = "ingest")
public record IngestProperties(
    Path outputDir,
    List<String> tournaments,
    URI ddragonUrl,
    List<String> ddragonLanguages,
    List<String> ddragonFiles,
    Integer sampleGamesPerTab) {

  public IngestProperties {
    Objects.requireNonNull(outputDir, "ingest.output-dir");
    Objects.requireNonNull(ddragonUrl, "ingest.ddragon-url");
    if (tournaments == null || tournaments.isEmpty()) {
      throw new IllegalArgumentException("ingest.tournaments must list at least one OverviewPage");
    }
    tournaments = List.copyOf(tournaments);
    ddragonLanguages = ddragonLanguages == null ? List.of() : List.copyOf(ddragonLanguages);
    ddragonFiles = ddragonFiles == null ? List.of() : List.copyOf(ddragonFiles);
    sampleGamesPerTab = sampleGamesPerTab == null ? 0 : sampleGamesPerTab;
    if (sampleGamesPerTab < 0) {
      throw new IllegalArgumentException("ingest.sample-games-per-tab must be 0 or more");
    }
  }
}
