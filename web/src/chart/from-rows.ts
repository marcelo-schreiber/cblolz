/**
 * A chart whenever the rows have one, for the answers the model gave none (user decision,
 * 2026-12-31): names with an amount are bars, and an amount along the years a line.
 */
import type { AnswerChart, AnswerData, AnswerItem } from "../answer";
import { locale } from "../i18n";

/** The number an item starts with ("1.234", "46,7%", "12 vitórias"); null for a time ("10:22"). */
function amount(written: string): number | null {
  const found = /^-?\d+(?:[.,]\d+)*(?![\d:])/.exec(written)?.[0];
  if (!found) return null;
  const [thousands, decimal] = locale.value === "en" ? [",", "."] : [".", ","];
  return Number(found.replaceAll(thousands, "").replace(decimal, "."));
}

const isYear = (cell: unknown) =>
  Number.isInteger(cell) && Number(cell) > 1990 && Number(cell) < 2100;

/** Null when no column is clearly what the question measured: never a guess. */
export function chartOfRows(items: AnswerItem[], data: AnswerData | null): AnswerChart | null {
  if (!data || data.rows.length < 2) return null;
  const columns = data.columns.map((name, c) => ({ name, cells: data.rows.map((row) => row[c]) }));
  const varied = columns.filter(({ cells }) => new Set(cells).size > 1);
  const numbers = varied.filter(({ cells }) => cells.every((n) => typeof n === "number"));
  const years = numbers.find(({ cells }) => cells.every(isYear));
  // A split's number says which one it is, not how much.
  const measures = numbers.filter((column) => column !== years && !/^split$/i.test(column.name));
  const texts = varied.filter(({ cells }) => cells.every((s) => typeof s === "string" && s !== ""));

  const listed = items.length === data.rows.length ? items : null;
  const names =
    texts.find(({ cells }) => listed?.every(({ label }, i) => label === cells[i])) ?? texts[0];
  if (!names && years) {
    const type = data.rows.length > 2 ? "line" : "bar";
    return measures[0] ? { type, x: years.name, y: [measures[0].name], series: null } : null;
  }
  // What the list says of each name or, without that, what the rows are in order of.
  const amounts = listed?.map(({ value }) => amount(value));
  const said = measures.find(({ cells }) =>
    amounts?.every((n, i) => n !== null && Math.abs(Number(cells[i]) - n) < 0.06),
  );
  const y = said ?? measures.find(({ cells }) => inOrder(cells as number[]));
  return names && y ? { type: "bar", x: names.name, y: [y.name], series: null } : null;
}

function inOrder(cells: number[]): boolean {
  const steps = cells.slice(1).map((n, i) => n - cells[i]!);
  return steps.every((step) => step <= 0) || steps.every((step) => step >= 0);
}
