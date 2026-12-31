package com.cblolz.analyst;

import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryException;
import com.cblolz.query.SqlExecutor;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Tells the model which words of a question are players. A nickname may also be an ordinary word:
 * "o jogador mago" was read as a champion of the class mage, and the question refused, as the
 * prompt has no list of players. Only the word after "jogador", "nome" or "nick" is looked up: "o
 * mago" alone may mean the class (user decision, 2026-12-31), and every other question stays as it
 * is.
 */
final class Nicknames {

  private static final Logger log = LoggerFactory.getLogger(Nicknames.class);

  /**
   * The name is only looked ahead at, as in "o jogador chamado Mago" one of these follows another.
   */
  private static final Pattern AFTER_PLAYER =
      Pattern.compile(
          "(?iu)\\b(?:jogador(?:a|es|as)?|players?|nome|name|nick(?:name)?|apelido|chamad[oa]|called)"
              + "(?=\\s+[\"'“‘]?([\\p{L}\\p{N}]+))");

  /** Enough to compare a few. Each call reserves its budget with the line already in the prompt. */
  private static final int MAX_NAMES = 3;

  private final SqlExecutor executor;

  /** As the database writes them, by their lower case; null until a question needs them. */
  private volatile Map<String, String> known;

  Nicknames(SqlExecutor executor) {
    this.executor = executor;
  }

  /**
   * A line for the end of the question, or "". Only names of the database go in it, as it writes
   * them: the model also compared one in lower case. The wording is measured (analyst.md).
   */
  String hint(String question) {
    var words = AFTER_PLAYER.matcher(question).results().map(found -> found.group(1)).toList();
    if (words.isEmpty()) {
      return "";
    }
    Map<String, String> all = known();
    String names =
        words.stream()
            .map(word -> all.get(word.toLowerCase(Locale.ROOT)))
            .filter(name -> name != null)
            .distinct()
            .limit(MAX_NAMES)
            .map(name -> '"' + name + '"')
            .collect(Collectors.joining(", "));
    return names.isEmpty() ? "" : "\nEstá em players.nickname, com esta grafia: " + names + ".";
  }

  private Map<String, String> known() {
    Map<String, String> loaded = known;
    if (loaded == null) {
      try {
        loaded =
            executor.runFixed(FixedQuery.NICKNAMES).rows().stream()
                .map(row -> (String) row.get(0))
                .collect(
                    Collectors.toUnmodifiableMap(
                        name -> name.toLowerCase(Locale.ROOT), name -> name, (a, b) -> a));
        known = loaded;
      } catch (QueryException e) {
        // The question is still asked, without the line.
        log.warn("Cannot load the nicknames now: {}", e.getMessage());
        return Map.of();
      }
    }
    return loaded;
  }
}
