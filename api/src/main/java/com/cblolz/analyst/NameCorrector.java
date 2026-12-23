package com.cblolz.analyst;

import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryException;
import com.cblolz.query.QueryResult;
import com.cblolz.query.SqlExecutor;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Fixes a misspelled player, team or champion in the generated SQL. The model copies the name as
 * the question wrote it ("tinows"), {@code LIKE '%tinows%'} matches nobody, and the user reads that
 * there is no data (or a count of 0) for a player the database has. Only a name that is in no name
 * of the database is touched, and only when a single name is close enough; the answer then says
 * which name it used, as somebody who never played here may be one letter away from somebody who
 * did.
 *
 * <p>No LLM call and no prompt text: the names come from the worker once ({@link
 * FixedQuery#NAMES}), and what goes into the SQL is one of them, in lower-case letters and digits.
 */
final class NameCorrector {

  private static final Logger log = LoggerFactory.getLogger(NameCorrector.class);

  /** Shorter names are too close to each other (Kaze, Kuri, Tay, Zay) to guess. */
  private static final int MIN_LENGTH = 5;

  /** From this length on, two typos still point to one name. */
  private static final int TWO_TYPOS_LENGTH = 8;

  /** The longest literal the validator accepts; a longer one is refused there anyway. */
  private static final int MAX_LENGTH = 50;

  private enum Kind {
    PLAYER,
    TEAM,
    CHAMPION,
    /** Only known not to be a typo: real names, items, teams of other leagues. */
    OTHER
  }

  /**
   * A name column compared with LIKE, in the shape the prompt asks for ({@code
   * regexp_replace(strip_accents(lower(p.nickname)), '[^a-z0-9]', '', 'g') LIKE '%tinows%'}) or
   * without the wrapping: the column, what is between it and LIKE, and the text.
   */
  private static final Pattern COMPARISON =
      Pattern.compile(
          "(?i)\\b(?<column>nickname|organization|team_name|champion|name)\\b\"?"
              + "(?:(?!\\b(?:nickname|organization|team_name|champion|name|and|or|when|then|as|from|where"
              + "|on|i?like)\\b)[^;]){0,60}?"
              + "\\bi?like\\s*'%?(?<text>[^'%]{1,50})%?'");

  private static final Pattern MARKS = Pattern.compile("\\p{M}+");
  private static final Pattern NOT_PLAIN = Pattern.compile("[^a-z0-9]");
  private static final Pattern SPACES = Pattern.compile("\\s+");

  /**
   * The SQL to run and the names put in it, as the database spells them (none: it is unchanged).
   */
  record Corrected(String sql, List<String> names) {}

  /**
   * Every name of the database, plain, and what each kind can be corrected to: the whole name or
   * one of its words, plain, with its spelling.
   */
  private record Names(Set<String> known, Map<Kind, Map<String, String>> candidates) {}

  private final SqlExecutor executor;
  private volatile Names names;

  NameCorrector(SqlExecutor executor) {
    this.executor = executor;
  }

  Corrected correct(String sql) {
    Matcher matcher = COMPARISON.matcher(sql);
    StringBuilder fixed = new StringBuilder();
    Set<String> used = new LinkedHashSet<>();
    int end = 0;
    while (matcher.find()) {
      String text = plain(matcher.group("text"));
      if (text.length() < MIN_LENGTH || text.length() > MAX_LENGTH) {
        continue;
      }
      Names all = names();
      if (all == null) {
        break;
      }
      if (all.known.stream().anyMatch(name -> name.contains(text))) {
        continue;
      }
      Map.Entry<String, String> closest = closest(text, kinds(matcher.group("column")), all);
      if (closest != null) {
        fixed.append(sql, end, matcher.start("text")).append(closest.getKey());
        end = matcher.end("text");
        used.add(closest.getValue());
      }
    }
    return used.isEmpty()
        ? new Corrected(sql, List.of())
        : new Corrected(fixed.append(sql, end, sql.length()).toString(), List.copyOf(used));
  }

  private static Set<Kind> kinds(String column) {
    return switch (column.toLowerCase(Locale.ROOT)) {
      case "nickname" -> EnumSet.of(Kind.PLAYER);
      case "champion" -> EnumSet.of(Kind.CHAMPION);
      case "name" -> EnumSet.of(Kind.TEAM, Kind.CHAMPION);
      default -> EnumSet.of(Kind.TEAM);
    };
  }

  /** The one name with the fewest typos between it and {@code text}; null when none or a tie. */
  private static Map.Entry<String, String> closest(String text, Set<Kind> kinds, Names all) {
    int best = text.length() < TWO_TYPOS_LENGTH ? 1 : 2;
    Map<String, String> found = new TreeMap<>();
    for (Kind kind : kinds) {
      for (Map.Entry<String, String> name : all.candidates.get(kind).entrySet()) {
        if (Math.abs(name.getKey().length() - text.length()) > best) {
          continue;
        }
        int typos = typos(text, name.getKey());
        if (typos < best) {
          found.clear();
          best = typos;
        }
        if (typos == best) {
          found.put(name.getKey(), name.getValue());
        }
      }
    }
    return found.size() == 1 ? found.entrySet().iterator().next() : null;
  }

  /** Letters added, left out, changed, or swapped with the next one. */
  static int typos(String a, String b) {
    int[][] d = new int[a.length() + 1][b.length() + 1];
    for (int i = 0; i <= a.length(); i++) {
      for (int j = 0; j <= b.length(); j++) {
        if (i == 0 || j == 0) {
          d[i][j] = i + j;
          continue;
        }
        int change = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
        d[i][j] = Math.min(Math.min(d[i - 1][j], d[i][j - 1]) + 1, d[i - 1][j - 1] + change);
        if (i > 1
            && j > 1
            && a.charAt(i - 1) == b.charAt(j - 2)
            && a.charAt(i - 2) == b.charAt(j - 1)) {
          d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
      }
    }
    return d[a.length()][b.length()];
  }

  /**
   * Null when they cannot be read now: the SQL runs as it is, and the next question tries again.
   */
  private Names names() {
    Names loaded = names;
    if (loaded != null) {
      return loaded;
    }
    synchronized (this) {
      if (names == null) {
        try {
          names = load(executor.runFixed(FixedQuery.NAMES, "all"));
          log.info("Names for typos: {}", names.known.size());
        } catch (QueryException | IllegalStateException e) {
          log.warn("Cannot load the names now: {}", e.getMessage());
        }
      }
      return names;
    }
  }

  private static Names load(QueryResult result) {
    if (result.truncated()) {
      throw new IllegalStateException("The names do not fit their limits");
    }
    Set<String> known = new HashSet<>();
    Map<Kind, Map<String, String>> candidates = new EnumMap<>(Kind.class);
    for (Kind kind : Kind.values()) {
      candidates.put(kind, new TreeMap<>());
    }
    for (List<Object> row : result.rows()) {
      Kind kind = Kind.valueOf((String) row.get(0));
      String name = (String) row.get(1);
      known.add(plain(name));
      List<String> forms = new ArrayList<>(List.of(name));
      forms.addAll(List.of(SPACES.split(name)));
      for (String form : forms) {
        if (plain(form).length() >= MIN_LENGTH - 1) {
          candidates.get(kind).putIfAbsent(plain(form), form);
        }
      }
    }
    return new Names(Set.copyOf(known), candidates);
  }

  /** As the prompt's regexp_replace(strip_accents(lower(...))): lower-case letters and digits. */
  private static String plain(String name) {
    String bare = MARKS.matcher(Normalizer.normalize(name, Normalizer.Form.NFD)).replaceAll("");
    return NOT_PLAIN.matcher(bare.toLowerCase(Locale.ROOT)).replaceAll("");
  }
}
