// Resolves a chartHint against the result rows. The hint only names columns; any unknown type or
// column means "no chart" (the LLM is never a source of values).
import type { AskResponse, Cell, ChartHint, ChartType } from './types';

export interface ResolvedChart {
  type: ChartType;
  x: number;
  y: number[];
  label: number | null;
  series: number | null;
  columns: string[];
  rows: Cell[][];
}

const TYPES: ChartType[] = ['bar', 'pie', 'scatter', 'line', 'map'];

export function resolveChart(hint: ChartHint | null, res: AskResponse): ResolvedChart | null {
  if (!hint || !TYPES.includes(hint.type as ChartType)) return null;
  const cols = res.data.columns;
  const idx = (c: string | undefined): number => (c === undefined ? -1 : cols.indexOf(c));
  const x = idx(hint.x);
  const y = hint.y.map((c) => idx(c));
  if (x < 0 || y.length === 0 || y.some((i) => i < 0)) return null;
  const label = hint.label === undefined ? null : idx(hint.label);
  const series = hint.series === undefined ? null : idx(hint.series);
  if (label === -1 || series === -1) return null;
  if (res.data.rows.length === 0) return null;
  return {
    type: hint.type as ChartType,
    x,
    y,
    label,
    series,
    columns: cols,
    rows: res.data.rows,
  };
}

export function asNumber(v: Cell): number {
  return typeof v === 'number' ? v : Number(v);
}

export function asText(v: Cell): string {
  return v === null ? '' : String(v);
}

/** Riot map units (Data Dragon map bounds); origin bottom-left, so y flips for the screen. */
export const MAP_MIN = -120;
export const MAP_MAX_X = 14870;
export const MAP_MAX_Y = 14980;

export function mapToUnit(x: number, y: number): [number, number] {
  return [(x - MAP_MIN) / (MAP_MAX_X - MAP_MIN), 1 - (y - MAP_MIN) / (MAP_MAX_Y - MAP_MIN)];
}
