package com.cblolz.replay;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The replays {@link ReplayExport} wrote when the database was built, one gzip file per game (~12
 * KB each) in the folder {@code replays} next to the database.
 */
public final class ReplayFiles {

  private static final Logger log = LoggerFactory.getLogger(ReplayFiles.class);

  private final Path directory;
  private final boolean available;

  public ReplayFiles(Path database) {
    this.directory = directory(database);
    this.available = Files.isDirectory(directory);
    if (!available) {
      log.warn("No replays in {}: build the database again (transform)", directory);
    }
  }

  /** Where the replays of {@code database} are. */
  public static Path directory(Path database) {
    return database.resolveSibling("replays");
  }

  static Path file(Path directory, String id) {
    return directory.resolve(id + ".json.gz");
  }

  /** Whether this database came with its replays. */
  public boolean available() {
    return available;
  }

  /** The replay as compressed (gzip) JSON, or null if there is no such game. */
  public byte[] gzip(String id) {
    // The pattern has neither dots nor slashes: an id never leaves the folder.
    if (!GameCatalog.isGameId(id)) {
      return null;
    }
    try {
      return Files.readAllBytes(file(directory, id));
    } catch (NoSuchFileException e) {
      return null;
    } catch (IOException e) {
      throw new UncheckedIOException("Cannot read the replay of " + id, e);
    }
  }
}
