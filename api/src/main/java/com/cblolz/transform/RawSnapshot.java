package com.cblolz.transform;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;
import java.util.zip.GZIPInputStream;

/** Read access to a raw snapshot written by {@code RawIngestor}. */
final class RawSnapshot {

  /** Orders Data Dragon versions numerically: 15.2.1 before 15.10.1. */
  static final Comparator<String> VERSION_ORDER =
      (a, b) -> {
        String[] x = a.split("\\.");
        String[] y = b.split("\\.");
        for (int i = 0; i < Math.min(x.length, y.length); i++) {
          int cmp = Integer.compare(Integer.parseInt(x[i]), Integer.parseInt(y[i]));
          if (cmp != 0) {
            return cmp;
          }
        }
        return Integer.compare(x.length, y.length);
      };

  private final Path root;
  private final ObjectMapper json;

  RawSnapshot(Path root, ObjectMapper json) {
    this.root = root;
    this.json = json;
  }

  List<Map<String, String>> cargo(String table) {
    try {
      return json.readValue(
          root.resolve("cargo").resolve(table + ".json").toFile(), new TypeReference<>() {});
    } catch (IOException e) {
      throw new UncheckedIOException("Missing or unreadable cargo table " + table, e);
    }
  }

  /** The day the snapshot was taken (manifest.json); empty in the test fixture, which has none. */
  Optional<LocalDate> fetchedOn() {
    Path manifest = root.resolve("manifest.json");
    if (!Files.isRegularFile(manifest)) {
      return Optional.empty();
    }
    try {
      String fetchedAt = json.readTree(manifest.toFile()).path("fetchedAt").asText();
      return Optional.of(LocalDate.ofInstant(Instant.parse(fetchedAt), ZoneOffset.UTC));
    } catch (IOException e) {
      throw new UncheckedIOException("Unreadable " + manifest, e);
    }
  }

  /** One game's Riot data, always in the shape of match-v5 ({@link MatchV4}). */
  record RiotGame(JsonNode match, JsonNode timeline) {}

  RiotGame game(String id) {
    JsonNode match = gzipJson(root.resolve("games").resolve(id + ".json.gz"));
    JsonNode timeline = gzipJson(root.resolve("timelines").resolve(id + ".json.gz"));
    return MatchV4.is(match)
        ? new RiotGame(MatchV4.match(match, timeline), MatchV4.timeline(timeline, match))
        : new RiotGame(match, timeline);
  }

  /** Data Dragon versions present in the snapshot, oldest first. */
  List<String> ddragonVersions() {
    Path dir = root.resolve("ddragon");
    try (Stream<Path> entries = Files.list(dir)) {
      return entries
          .filter(Files::isDirectory)
          .map(p -> p.getFileName().toString())
          .sorted(VERSION_ORDER)
          .toList();
    } catch (IOException e) {
      throw new UncheckedIOException("Missing Data Dragon directory " + dir, e);
    }
  }

  JsonNode ddragon(String version, String language, String file) {
    Path path = root.resolve("ddragon").resolve(version).resolve(language).resolve(file);
    try {
      return json.readTree(path.toFile());
    } catch (IOException e) {
      throw new UncheckedIOException("Missing or unreadable " + path, e);
    }
  }

  private JsonNode gzipJson(Path path) {
    try (InputStream raw = Files.newInputStream(path);
        InputStream in = new GZIPInputStream(raw)) {
      return json.readTree(in);
    } catch (IOException e) {
      throw new UncheckedIOException("Missing or unreadable " + path, e);
    }
  }
}
