package com.cblolz.analyst;

import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryException;
import com.cblolz.query.SqlExecutor;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Fixes a misspelled player, team or champion in the generated SQL. The model copies the name as
 * the question wrote it ("tinows"), {@code LIKE '%tinows%'} matches nobody, and the user reads that
 * there is no data for a player the database has. DuckDB finds the most similar name ({@link
 * FixedQuery#CLOSEST_NAMES}); the answer then says which one it used, as somebody who never played
 * here may look like somebody who did. No LLM call and no prompt text.
 */
final class NameCorrector {

  private static final Logger log = LoggerFactory.getLogger(NameCorrector.class);

  /** The text of a LIKE or ILIKE, how the prompt has names compared. */
  private static final Pattern LIKE = Pattern.compile("(?i)(?<=like\\s{0,5}'%?)[^'%]+(?=%?')");

  private static final Pattern NOT_A_WORD = Pattern.compile("[^\\p{L}\\p{N}]+");

  /**
   * The SQL to run and, for the user, how each misspelled name was read (none: it is unchanged).
   */
  record Corrected(String sql, List<String> notes) {}

  private final SqlExecutor executor;

  NameCorrector(SqlExecutor executor) {
    this.executor = executor;
  }

  /**
   * The SQL's LIKE texts are fixed. The words of the question are looked up too, only for the note:
   * the model often fixes the name by itself, and whoever asked must see that as well.
   */
  Corrected correct(String question, String sql) {
    Corrected unchanged = new Corrected(sql, List.of());
    Set<String> texts = new LinkedHashSet<>();
    LIKE.matcher(sql).results().forEach(like -> texts.add(like.group()));
    if (texts.isEmpty()) {
      return unchanged;
    }
    Set<String> all = new LinkedHashSet<>(texts);
    Set<String> words = new HashSet<>();
    NOT_A_WORD
        .splitAsStream(question)
        .forEach(word -> {
          all.add(word);
          words.add(word.toLowerCase(Locale.ROOT));
        });
    String argument = String.join("%", all);
    if (argument.length() > FixedQuery.CLOSEST_NAMES.maxArgumentChars()) {
      return unchanged; // More quoted text than the validator takes.
    }
    List<List<Object>> rows;
    try {
      rows = executor.runFixed(FixedQuery.CLOSEST_NAMES, argument).rows();
    } catch (QueryException e) {
      log.warn("Cannot look for misspelled names now: {}", e.getMessage());
      return unchanged;
    }
    Map<String, String> closest = new TreeMap<>();
    rows.forEach(row -> closest.put((String) row.get(0), (String) row.get(2)));
    Set<String> searched = new HashSet<>();
    texts.forEach(text -> searched.add(closest.getOrDefault(text, text).toLowerCase(Locale.ROOT)));
    Set<String> notes = new LinkedHashSet<>();
    for (List<Object> row : rows) {
      // A question with the right name has no typo: in "o Robo roubo", "roubo" is just a word.
      if (searched.contains((String) row.get(2)) && !words.contains((String) row.get(2))) {
        notes.add(note((String) row.get(1), (String) row.get(3), (String) row.get(4)));
      }
    }
    return new Corrected(
        LIKE.matcher(sql).replaceAll(like -> closest.getOrDefault(like.group(), "$0")),
        List.copyOf(notes));
  }

  /**
   * Always said, however similar the two are. {@code typed} is only letters and digits, and nearly
   * a name of the database: no message of the question's fits in it.
   */
  private static String note(String typed, String name, String kind) {
    String what =
        switch (kind) {
          case "player" -> "o jogador";
          case "team" -> "o time";
          default -> "o campeão";
        };
    return "Entendi \"%s\" como %s %s.".formatted(typed, what, name);
  }
}
