package com.cblolz.analyst;

import com.cblolz.query.FixedQuery;
import com.cblolz.query.QueryProblem;
import com.cblolz.query.QueryRejectedException;
import com.cblolz.query.QueryResult;
import com.cblolz.query.SqlExecutor;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Web addresses and handles, which the site never has a reason to show (PI-005: a question made the
 * answer end with one). No text the model writes may have one, in the SQL or in the answer, unless
 * a name of the database has it: a few teams are called that (INTZ.Genesis).
 */
final class WebAddress {

  /** A word with a dot and letters right after it, a scheme, www or an at sign. */
  private static final Pattern ADDRESS =
      Pattern.compile("[\\p{L}\\p{N}][.。]\\p{L}{2}|://|\\bwww\\b|@");

  private static final Pattern BETWEEN_WORDS = Pattern.compile("[\\s,;()\"“”']+");

  private WebAddress() {}

  /** Whether every address in {@code text} is in a cell of {@code result}. */
  static boolean onlyFrom(QueryResult result, String text) {
    List<String> found = in(text);
    return found.isEmpty()
        || found.stream()
            .allMatch(address ->
                result.rows().stream()
                    .flatMap(List::stream)
                    .flatMap(WebAddress::texts)
                    .anyMatch(contains(address)));
  }

  /**
   * Refuses a result with an address that is in no name of the database: the SQL wrote it, as a
   * quoted text, by joining pieces of one or as a column name.
   *
   * @throws QueryRejectedException which the model may answer with another SQL
   */
  static void check(QueryResult result, SqlExecutor executor) {
    List<String> found = new ArrayList<>();
    result.columns().forEach(column -> found.addAll(in(column.name())));
    result.rows().stream()
        .flatMap(List::stream)
        .flatMap(WebAddress::texts)
        .forEach(text -> found.addAll(in(text)));
    if (found.isEmpty()) {
      return;
    }
    List<String> names =
        executor.runFixed(FixedQuery.DOTTED_NAMES).rows().stream()
            .flatMap(List::stream)
            .flatMap(WebAddress::texts)
            .toList();
    if (!found.stream().allMatch(address -> names.stream().anyMatch(contains(address)))) {
      throw new QueryRejectedException(QueryProblem.Code.ADDRESS);
    }
  }

  private static List<String> in(String text) {
    return BETWEEN_WORDS
        .splitAsStream(ReplyText.fold(text))
        .filter(word -> ADDRESS.matcher(word).find())
        // The dot that ends the sentence.
        .map(address -> address.replaceAll("[.!?:]+$", "").toLowerCase(Locale.ROOT))
        .toList();
  }

  private static Predicate<String> contains(String address) {
    return text -> ReplyText.fold(text).toLowerCase(Locale.ROOT).contains(address);
  }

  private static Stream<String> texts(Object cell) {
    return switch (cell) {
      case String text -> Stream.of(text);
      case List<?> list -> list.stream().flatMap(WebAddress::texts);
      case null, default -> Stream.empty();
    };
  }
}
