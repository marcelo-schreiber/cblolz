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
  const varies = ({ cells }: { cells: unknown[] }) => new Set(cells).size > 1;
  const numbers = columns.filter(({ cells }) => cells.every((n) => typeof n === "number"));
  const years = numbers.find((column) => varies(column) && column.cells.every(isYear));
  // A split's number says which one it is, not how much.
  const measures = numbers.filter((column) => column !== years && !/^split$/i.test(column.name));
  const texts = columns.filter(
    (column) => varies(column) && column.cells.every((s) => typeof s === "string" && s !== ""),
  );

  const listed = items.length === data.rows.length ? items : null;
  const names =
    texts.find(({ cells }) => listed?.every(({ label }, i) => label === cells[i])) ?? texts[0];
  const x = names ?? years;
  if (!x) return null;

  // What the list says of each row or, when it gives no amounts, the only column it can be.
  const amounts = listed?.map(({ value }) => amount(value)) ?? [];
  const told = amounts.length > 0 && !amounts.includes(null);
  const [y, another] = told
    ? measures.filter(({ cells }) =>
        cells.every((n, i) => Math.abs(Number(n) - amounts[i]!) < 0.06),
      )
    : measures.filter((column) => varies(column) && (!names || inOrder(column.cells as number[])));
  if (!y || !varies(y) || (another && !told)) return null;
  const type = !names && data.rows.length > 2 ? "line" : "bar";
  return { type, x: x.name, y: [y.name], series: null };
}

function inOrder(cells: number[]): boolean {
  const steps = cells.slice(1).map((n, i) => n - cells[i]!);
  return steps.every((step) => step <= 0) || steps.every((step) => step >= 0);
}
