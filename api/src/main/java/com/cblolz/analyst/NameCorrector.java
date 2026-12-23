package com.cblolz.analyst;

import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryException;
import com.cblolz.query.SqlExecutor;
import java.util.LinkedHashSet;
import java.util.List;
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

  /** The validator refuses SQL with more quoted text than this. */
  private static final int MAX_CHARS = 200;

  /**
   * The SQL to run and the names put in it, as the database spells them (none: it is unchanged).
   */
  record Corrected(String sql, List<String> names) {}

  private final SqlExecutor executor;

  NameCorrector(SqlExecutor executor) {
    this.executor = executor;
  }

  Corrected correct(String sql) {
    Corrected unchanged = new Corrected(sql, List.of());
    Set<String> texts = new LinkedHashSet<>();
    LIKE.matcher(sql).results().forEach(like -> texts.add(like.group()));
    String argument = String.join("%", texts);
    if (texts.isEmpty() || argument.length() > MAX_CHARS) {
      return unchanged;
    }
    Map<String, String> closest = new TreeMap<>();
    Set<String> names = new LinkedHashSet<>();
    try {
      for (List<Object> row : executor.runFixed(FixedQuery.CLOSEST_NAMES, argument).rows()) {
        closest.put((String) row.get(0), (String) row.get(1));
        names.add((String) row.get(2));
      }
    } catch (QueryException e) {
      log.warn("Cannot look for misspelled names now: {}", e.getMessage());
      return unchanged;
    }
    return new Corrected(
        LIKE.matcher(sql).replaceAll(like -> closest.getOrDefault(like.group(), "$0")),
        List.copyOf(names));
  }
}
