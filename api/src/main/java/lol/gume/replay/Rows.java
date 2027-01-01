package lol.gume.replay;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lol.gume.query.QueryResult;

/** Rows of a query as objects keyed by column name, in column order (for JSON). */
final class Rows {

  private Rows() {}

  static Map<String, Object> byName(QueryResult result, List<Object> row) {
    Map<String, Object> out = new LinkedHashMap<>();
    for (int i = 0; i < result.columns().size(); i++) {
      out.put(result.columns().get(i).name(), row.get(i));
    }
    return out;
  }
}
