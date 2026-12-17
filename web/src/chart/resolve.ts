/**
 * The API's chart (column names) resolved against its rows (column indices). The API already
 * checked it; anything that still does not fit gives no chart, never a guess.
 */
import type { AnswerChart, AnswerData } from "../api";

export type Cell = string | number | boolean | null;
export type ChartType = AnswerChart["type"];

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

export function asNumber(v: Cell | undefined): number {
  return typeof v === "number" ? v : Number(v);
}

export function asText(v: Cell | undefined): string {
  return v === null || v === undefined ? "" : String(v);
}
