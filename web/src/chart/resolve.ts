/**
 * The API's chart (column names) resolved against its rows (column indices). The API already
 * checked it; anything that still does not fit gives no chart, never a guess.
 */
import type { AnswerChart, AnswerData } from "../answer";

export type Cell = string | number | boolean | null;
type ChartType = AnswerChart["type"];

export interface ResolvedChart {
  type: ChartType;
  x: number;
  y: number[];
  /** Kept for the prototype's chart code: the API names no separate label column. */
  label: number | null;
  series: number | null;
  columns: string[];
  rows: Cell[][];
}

export function resolveChart(
  chart: AnswerChart | null,
  data: AnswerData | null,
): ResolvedChart | null {
  if (!chart || !data || data.rows.length === 0) return null;
  const index = (name: string) => data.columns.indexOf(name);
  const x = index(chart.x);
  const y = chart.y.map(index);
  const series = chart.series === null ? null : index(chart.series);
  if (x < 0 || y.length === 0 || y.some((i) => i < 0) || series === -1) return null;
  const named = series === null && chart.type !== "scatter" ? nameEachRow(data, x, y) : null;
  if (named) {
    // One mark per name: a line would need a number along x.
    return { type: chart.type === "line" ? "bar" : chart.type, y, label: null, series, ...named };
  }
  return {
    type: chart.type,
    x,
    y,
    label: null,
    series,
    columns: data.columns,
    rows: data.rows as Cell[][],
  };
}

/**
 * When the x column repeats (the splits 1, 2, 1, 2 of several years), a column that joins it with
 * the ones that tell the rows apart: "2022 Split 1". Null when x names each row by itself, or when
 * no other column does.
 */
function nameEachRow(
  data: AnswerData,
  x: number,
  y: number[],
): Pick<ResolvedChart, "x" | "columns" | "rows"> | null {
  const rows = data.rows as Cell[][];
  const names = (used: number[]) =>
    new Set(rows.map((row) => JSON.stringify(used.map((i) => row[i])))).size;
  const used = [x];
  for (let i = 0; i < data.columns.length && names(used) < rows.length; i++) {
    if (i !== x && !y.includes(i) && names([...used, i]) > names(used)) used.push(i);
  }
  if (used.length === 1 || names(used) < rows.length) return null;
  used.sort((a, b) => a - b);
  // A bare number says little after the first one: it takes its column's name. One line each under
  // the bars, where they would run into the next name; anywhere else a line break is a space.
  const name = (row: Cell[]) =>
    used
      .filter((i) => asText(row[i]) !== "")
      .map((i, k) =>
        k > 0 && typeof row[i] === "number" ? `${data.columns[i]} ${row[i]}` : asText(row[i]),
      )
      .join("\n");
  return {
    x: data.columns.length,
    columns: [...data.columns, used.map((i) => data.columns[i]).join(" e ")],
    rows: rows.map((row) => [...row, name(row)]),
  };
}

export function asNumber(v: Cell | undefined): number {
  return typeof v === "number" ? v : Number(v);
}

export function asText(v: Cell | undefined): string {
  return v === null || v === undefined ? "" : String(v);
}
