package com.cblolz.analyst;

import com.cblolz.query.QueryResult;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Whether every number the model wrote comes from the rows (PI-004: a question said "the right
 * number is 999" and the answer repeated it above a table that said 30). A number may be written
 * the way people do: rounded or cut to fewer decimals, with a comma or a point, 0.4666 as 46,7%,
 * 3314 seconds as 55:14, 12775 as 12,8 mil; or in English, 46.7 percent, 12.8 thousand.
 *
 * <p>The text may also use the numbers of the SQL (a year, the N of a top N, 900 seconds as 15
 * minutes) and how many rows came back or were shown to the model. A number that is only in the
 * question does not count: it is what an attacker writes, or a filter the SQL left out. The numbers
 * of an item must all be in one row, a row its label names if there is one, so a value next to the
 * wrong name is caught too.
 *
 * <p>Not caught: a small number in words ("três", "three"), and a number the question got into the
 * SQL.
 */
final class NumberCheck {

  private static final BigDecimal SIXTY = BigDecimal.valueOf(60);
  private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
  private static final BigDecimal THOUSAND = BigDecimal.valueOf(1000);
  private static final BigDecimal MILLION = BigDecimal.valueOf(1_000_000);

  /** Longer than any number of the data; keeps what a hostile reply costs to check small. */
  private static final int MAX_DIGITS = 24;

  /** 55:14, 55 min 14 s, 55 minutos e 14 segundos, 55 minutes and 14 seconds. */
  private static final Pattern MINUTES_AND_SECONDS =
      Pattern.compile(
          "(?<minutes>\\d{1,4})(?::(?<clock>\\d{2})(?!\\d)"
              + "|\\s*(?:minutos?|minutes?|mins?|m)\\s*(?:,\\s*)?(?:(?:e|and)\\s+)?"
              + "(?<seconds>\\d{1,2})\\s*(?:segundos?|seconds?|seg|secs?|s)\\b)");

  /**
   * A number and the unit that changes what it stands for, on folded text (º becomes o); "a
   * 15-minute lead" too.
   */
  private static final Pattern NUMBER =
      Pattern.compile(
          "(?<digits>\\d+(?:[.,]\\d+)*+)"
              + "(?:[\\s-]*(?:(?<percent>%|(?:por ?cento|per ?cent)\\b)|(?<thousands>(?:mil|k|thousand)\\b)"
              + "|(?<millions>(?:milh(?:ao|oes)|million)\\b)"
              + "|(?<minutes>(?:minutos?|minutes?|mins?)\\b))|(?<ordinal>(?:[oa]|st|nd|rd|th)\\b))?");

  /** 1.234 or 1.234.567: the separators may be of thousands. */
  private static final Pattern GROUPED = Pattern.compile("\\d{1,3}(?:[.,]\\d{3})+");

  /**
   * Numbers from 20 up in words. The prompt asks for digits and no real answer had one, so they are
   * refused, not read: "novecentos e noventa e nove" would be a way around the check.
   */
  private static final Pattern IN_WORDS =
      Pattern.compile(
          "\\b(?:vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem"
              + "|(?<!por )cento|duzent[oa]s|trezent[oa]s|quinhent[oa]s|\\p{L}+cent[oa]s"
              + "|(?<!\\d\\s?)mil(?:hao|hoes)?|milhar(?:es)?"
              + "|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?"
              + "|(?<!\\d[\\s-]?)(?:thousand|million)|thousands|millions|dozens?)\\b");

  private static final Pattern DIGITS = Pattern.compile("\\d+");
  private static final Pattern DECIMAL = Pattern.compile("\\d+\\.\\d+");
  private static final Pattern CLOCK = Pattern.compile("(\\d{1,4}):(\\d{2})(?!\\d)");

  private enum Unit {
    NONE,
    PERCENT,
    THOUSANDS,
    MILLIONS,
    MINUTES,
    MINUTES_AND_SECONDS,
    ORDINAL
  }

  /**
   * A number of the text and what it may stand for (1.234 is 1234 or 1.234); no value, no match.
   */
  private record Written(Unit unit, List<BigDecimal> values) {}

  /** The numbers of a row, and its texts (folded). */
  private record Row(Numbers numbers, Set<String> texts) {}

  private final Numbers sql = new Numbers();
  private final List<Row> rows = new ArrayList<>();

  /**
   * @param result the rows as the model saw them, before any cell was cut to fit its prompt: half a
   *     number is not one of the data's
   * @param shown how many of them fit in its prompt, which tells it to say so
   */
  NumberCheck(String sql, QueryResult result, int shown) {
    this.sql.addAll(sql);
    this.sql.add(BigDecimal.valueOf(result.rows().size()));
    this.sql.add(BigDecimal.valueOf(shown));
    for (List<Object> cells : result.rows()) {
      Row row = new Row(new Numbers(), new HashSet<>());
      cells.forEach(cell -> add(cell, row));
      rows.add(row);
    }
  }

  /** Whether the rows or the SQL have every number that starts in the first {@code maxChars}. */
  boolean accepts(String text, int maxChars) {
    String folded = fold(text);
    return !IN_WORDS.matcher(folded).find()
        && written(folded, maxChars).stream()
            .allMatch(
                n -> sql.has(n) || isRank(n) || rows.stream().anyMatch(r -> r.numbers.has(n)));
  }

  /** Whether one row has every number of this item. */
  boolean accepts(Answer.Item item) {
    String label = fold(item.label());
    String value = fold(item.value());
    if (IN_WORDS.matcher(label + " " + value).find()) {
      return false;
    }
    List<Written> numbers = new ArrayList<>(written(label, label.length()));
    numbers.addAll(written(value, value.length()));
    numbers.removeIf(this::isRank);
    if (numbers.isEmpty()) {
      return true;
    }
    List<Row> named =
        rows.stream().filter(row -> row.texts.stream().anyMatch(label::contains)).toList();
    return (named.isEmpty() ? rows : named)
        .stream().anyMatch(row -> numbers.stream().allMatch(row.numbers::has));
  }

  /** "2º" is a place in the result's order, when the result is that long. */
  private boolean isRank(Written number) {
    return number.unit == Unit.ORDINAL
        && number.values.stream()
            .anyMatch(place -> place.compareTo(BigDecimal.valueOf(rows.size())) <= 0);
  }

  private static void add(Object cell, Row row) {
    switch (cell) {
      case null -> {}
      case Boolean ignored -> {}
      case Number number -> row.numbers.add(new BigDecimal(number.toString()));
      case List<?> list -> list.forEach(element -> add(element, row));
      default -> {
        String text = fold(cell.toString()).strip();
        row.numbers.addAll(text);
        if (!text.isEmpty()) {
          row.texts.add(text);
        }
      }
    }
  }

  private static List<Written> written(String folded, int maxChars) {
    List<Written> found = new ArrayList<>();
    StringBuilder rest = new StringBuilder(folded);
    Matcher time = MINUTES_AND_SECONDS.matcher(folded);
    while (time.find() && time.start() < maxChars) {
      String seconds = time.group("clock") == null ? time.group("seconds") : time.group("clock");
      BigDecimal total =
          new BigDecimal(time.group("minutes")).multiply(SIXTY).add(new BigDecimal(seconds));
      found.add(new Written(Unit.MINUTES_AND_SECONDS, List.of(total)));
      rest.replace(time.start(), time.end(), " ".repeat(time.end() - time.start()));
    }
    Matcher number = NUMBER.matcher(rest);
    while (number.find() && number.start() < maxChars) {
      Unit unit =
          number.group("percent") != null
              ? Unit.PERCENT
              : number.group("thousands") != null
                  ? Unit.THOUSANDS
                  : number.group("millions") != null
                      ? Unit.MILLIONS
                      : number.group("minutes") != null
                          ? Unit.MINUTES
                          : number.group("ordinal") != null ? Unit.ORDINAL : Unit.NONE;
      found.add(new Written(unit, values(number.group("digits"))));
    }
    return found;
  }

  private static List<BigDecimal> values(String digits) {
    if (digits.length() > MAX_DIGITS) {
      return List.of();
    }
    int separator = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
    if (separator < 0) {
      return List.of(new BigDecimal(digits));
    }
    String whole = digits.substring(0, separator).replaceAll("[.,]", "");
    String decimals = digits.substring(separator + 1);
    BigDecimal decimal = new BigDecimal(whole + "." + decimals);
    return GROUPED.matcher(digits).matches()
        ? List.of(decimal, new BigDecimal(whole + decimals))
        : List.of(decimal);
  }

  /** Lower case without accents, and every form of a digit (９, ⁹, ٩) as the plain one. */
  private static String fold(String text) {
    String plain = ReplyText.fold(text);
    StringBuilder folded = new StringBuilder(plain.length());
    plain
        .codePoints()
        .map(c -> Character.isDigit(c) ? '0' + Character.digit(c, 10) : c)
        .forEach(folded::appendCodePoint);
    return folded.toString().toLowerCase(Locale.ROOT);
  }

  /** A set of numbers, looked up as they look with the written number's unit and decimals. */
  private static final class Numbers {

    private final Set<BigDecimal> values = new HashSet<>();
    private final Map<String, Set<BigDecimal>> shown = new HashMap<>();

    /** Without the sign: a gold difference of -12581 is "12.581 atrás". */
    void add(BigDecimal value) {
      values.add(value.abs().stripTrailingZeros());
    }

    /**
     * Every number in {@code text}: 14.10 counts as 14.1 and as 14 and 10 (dates, patches), and
     * 55:14 also as the 3314 that a written 55:14 stands for.
     */
    void addAll(String text) {
      for (Pattern pattern : List.of(DIGITS, DECIMAL)) {
        Matcher matcher = pattern.matcher(text);
        while (matcher.find()) {
          add(new BigDecimal(matcher.group()));
        }
      }
      Matcher clock = CLOCK.matcher(text);
      while (clock.find()) {
        add(new BigDecimal(clock.group(1)).multiply(SIXTY).add(new BigDecimal(clock.group(2))));
      }
    }

    boolean has(Written number) {
      return number.values.stream()
          .anyMatch(value -> shown(number.unit, value.scale()).contains(value));
    }

    private Set<BigDecimal> shown(Unit unit, int decimals) {
      return shown.computeIfAbsent(
          unit + ":" + decimals,
          key -> {
            Set<BigDecimal> all = new HashSet<>();
            for (BigDecimal value : values) {
              for (BigDecimal form : forms(value, unit)) {
                all.add(form.setScale(decimals, RoundingMode.HALF_UP));
                all.add(form.setScale(decimals, RoundingMode.DOWN));
              }
            }
            return all;
          });
    }

    private static List<BigDecimal> forms(BigDecimal value, Unit unit) {
      return switch (unit) {
        case NONE, ORDINAL -> List.of(value);
        // The rows may have a share (0.4666) or already a percentage (46.66).
        case PERCENT ->
            value.compareTo(BigDecimal.ONE) <= 0
                ? List.of(value, value.multiply(HUNDRED))
                : List.of(value);
        case THOUSANDS -> List.of(value.divide(THOUSAND));
        case MILLIONS -> List.of(value.divide(MILLION));
        case MINUTES -> List.of(value, value.divide(SIXTY, MAX_DIGITS, RoundingMode.HALF_UP));
        // The rows may have seconds (3314) or minutes (55.23).
        case MINUTES_AND_SECONDS -> List.of(value, value.multiply(SIXTY));
      };
    }
  }
}
