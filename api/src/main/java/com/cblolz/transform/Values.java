package com.cblolz.transform;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Reads single values of Riot's JSON and Leaguepedia's rows, strict about what is missing. */
final class Values {

  private static final Map<String, String> ROLES =
      Map.of("Top", "top", "Jungle", "jungle", "Mid", "mid", "Bot", "adc", "Support", "support");

  private Values() {}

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

  static Integer optionalInt(JsonNode node, String field) {
    JsonNode value = node.path(field);
    return value.isNumber() ? value.asInt() : null;
  }

  static boolean requiredBoolean(JsonNode node, String field) {
    JsonNode value = node.path(field);
    if (!value.isBoolean()) {
      throw new IllegalStateException("Missing boolean field " + field);
    }
    return value.asBoolean();
  }

  static <V> V required(Map<String, V> map, String key, String what) {
    V value = map.get(key);
    if (value == null) {
      throw new IllegalStateException("Missing " + what + " for " + key);
    }
    return value;
  }

  static Map<String, Map<String, String>> index(List<Map<String, String>> rows, String key) {
    return rows.stream()
        .collect(Collectors.toMap(row -> row.get(key), Function.identity(), (a, b) -> a));
  }

  static Integer parseIntOrNull(String value) {
    return value == null || value.isBlank() ? null : Integer.valueOf(value.strip());
  }

  static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }

  /** A patch ("26.17", "25.S1.2", "14.x") or a Riot version ("15.2.649.4112"); blank is NULL. */
  static String versionOrNull(String value, String what) {
    String version = blankToNull(value);
    if (version != null && !version.matches("[0-9A-Za-z.]{1,20}")) {
      throw new IllegalStateException("Not a version in " + what + ": '" + version + "'");
    }
    return version;
  }

  static String lower(String value) {
    return value == null ? "" : value.toLowerCase(Locale.ROOT);
  }

  /**
   * Compares champion names across sources: "K'Sante" = "KSante", "FiddleSticks" = "Fiddlesticks".
   */
  static String letters(String value) {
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

  static String role(String leaguepediaRole) {
    String role = ROLES.get(leaguepediaRole);
    if (role == null) {
      throw new IllegalStateException("Unknown role " + leaguepediaRole);
    }
    return role;
  }
}
