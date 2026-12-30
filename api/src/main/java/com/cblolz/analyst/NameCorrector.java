package com.cblolz.analyst;

import com.cblolz.Language;
import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryException;
import com.cblolz.query.SqlExecutor;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.MatchResult;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Fixes a misspelled player, team or champion in the generated SQL. The model copies the name as
 * the question wrote it ("tinows"), the filter matches nobody, and the user reads that there is no
 * data for a player the database has. Every text the SQL compares is looked up, however it does it
 * (=, IN, LIKE). DuckDB finds the most similar name ({@link FixedQuery#CLOSEST_NAMES}); the answer
 * then says which one it used, as somebody who never played here may look like somebody who did. No
 * LLM call and no prompt text.
 *
 * <p>The question itself is not corrected: "mortes" is as close to Morttheus, and "para" to Parang,
 * as "tinows" is to tinowns.
 */
final class NameCorrector {

  private static final Logger log = LoggerFactory.getLogger(NameCorrector.class);

  private static final String TEXT = "'(?:[^']++|'')*+'";

  private static final Pattern QUOTED = Pattern.compile(TEXT);

  /**
   * A text the SQL compares with something, or anything else in quotes, which is skipped: the title
   * of a column, or a text to show ({@code ELSE 'Não'} is no player called Nano).
   */
  private static final Pattern COMPARED =
      Pattern.compile(
          "(?i)\"[^\"]*\"|(?<compared>(?:=|<>|\\bi?like)\\s*TEXT|\\bin\\s*\\(\\s*TEXT(?:\\s*,\\s*TEXT)*+)|TEXT"
              .replace("TEXT", TEXT));

  /** A text without its wildcards: whole for =, the parts between them for LIKE. */
  private static final Pattern PART = Pattern.compile("[^%]+");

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
   * The texts the SQL compares are fixed. The words of the question are looked up too, only for the
   * note: the model often fixes the name by itself, and whoever asked must see that as well.
   */
  Corrected correct(String question, String sql, Language language) {
    Corrected unchanged = new Corrected(sql, List.of());
    Set<String> texts = new LinkedHashSet<>();
    COMPARED
        .matcher(sql)
        .results()
        .filter(found -> found.group("compared") != null)
        .flatMap(found -> QUOTED.matcher(found.group()).results())
        .flatMap(quoted -> PART.matcher(unquoted(quoted)).results())
        .forEach(part -> texts.add(part.group()));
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
    Map<String, List<Object>> closest = new HashMap<>();
    rows.forEach(row -> closest.put((String) row.get(0), row));
    Set<String> searched = new HashSet<>();
    texts.forEach(text ->
        searched.add(
            closest.containsKey(text)
                ? (String) closest.get(text).get(2)
                : NOT_A_WORD.matcher(text).replaceAll("").toLowerCase(Locale.ROOT)));
    Set<String> notes = new LinkedHashSet<>();
    for (List<Object> row : rows) {
      // A question with the right name has no typo: in "o Robo roubo", "roubo" is just a word.
      if (searched.contains((String) row.get(2)) && !words.contains((String) row.get(2))) {
        notes.add(note((String) row.get(1), (String) row.get(3), (String) row.get(4), language));
      }
    }
    return new Corrected(
        COMPARED
            .matcher(sql)
            .replaceAll(found ->
                Matcher.quoteReplacement(
                    found.group("compared") == null
                        ? found.group()
                        : QUOTED
                            .matcher(found.group())
                            .replaceAll(quoted ->
                                Matcher.quoteReplacement(fixed(unquoted(quoted), closest))))),
        List.copyOf(notes));
  }

  private static String unquoted(MatchResult quoted) {
    return quoted.group().substring(1, quoted.group().length() - 1);
  }

  /**
   * The quoted text with its misspelled names replaced: by the name as the database writes it, or,
   * between wildcards, by its letters and digits, which is how the prompt has LIKE compare names.
   */
  private static String fixed(String text, Map<String, List<Object>> closest) {
    int column = text.contains("%") ? 2 : 3;
    String name =
        PART.matcher(text)
            .replaceAll(part ->
                Matcher.quoteReplacement(
                    closest.containsKey(part.group())
                        ? ((String) closest.get(part.group()).get(column)).replace("'", "''")
                        : part.group()));
    return "'" + name + "'";
  }

  /**
   * Always said, however similar the two are. {@code typed} is only letters and digits, and nearly
   * a name of the database: no message of the question's fits in it.
   */
  private static String note(String typed, String name, String kind, Language language) {
    String what =
        switch (kind) {
          case "player" -> language.pick("o jogador", "the player");
          case "team" -> language.pick("o time", "the team");
          default -> language.pick("o campeão", "the champion");
        };
    return language
        .pick("Entendi \"%s\" como %s %s.", "Read \"%s\" as %s %s.")
        .formatted(typed, what, name);
  }
}
