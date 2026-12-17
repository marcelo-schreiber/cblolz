package com.cblolz.transform;

import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;

/**
 * A table the transformer writes: its schema, name and columns in the schema's order. Tables in
 * {@code main} are what the LLM sees and may query; other schemas (such as {@code media}) are for
 * fixed, non-LLM reads only.
 */
final class Table {

  private final String schema;
  private final String name;
  private final List<Column<?>> columns;
  private final Map<Column<?>, Integer> index = new IdentityHashMap<>();

  Table(String name, Column<?>... columns) {
    this("main", name, columns);
  }

  Table(String schema, String name, Column<?>... columns) {
    this.schema = schema;
    this.name = name;
    this.columns = List.of(columns);
    for (int i = 0; i < columns.length; i++) {
      if (index.put(columns[i], i) != null) {
        throw new IllegalArgumentException(name + " lists " + columns[i].name() + " twice");
      }
    }
  }

  String schema() {
    return schema;
  }

  String name() {
    return name;
  }

  /** {@code name} in {@code main}, {@code schema.name} elsewhere. */
  String qualifiedName() {
    return "main".equals(schema) ? name : schema + "." + name;
  }

  List<Column<?>> columns() {
    return columns;
  }

  /** A new, empty row of this table. */
  Row row() {
    return new Row(this);
  }

  int indexOf(Column<?> column) {
    Integer i = index.get(column);
    if (i == null) {
      throw new IllegalArgumentException(column.name() + " is not a column of " + name);
    }
    return i;
  }

  @Override
  public String toString() {
    return name + columns;
  }
}
