package com.cblolz.replay;

import com.cblolz.query.QueryResult;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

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

  static List<Map<String, Object>> all(QueryResult result) {
    List<Map<String, Object>> out = new ArrayList<>(result.rows().size());
    for (List<Object> row : result.rows()) {
      out.add(byName(result, row));
    }
    return out;
  }
}
