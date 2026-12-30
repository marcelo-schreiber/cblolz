/** A list of amounts ("LOUD 5, FURIA 2...") is a bar chart of the rows it was written from. */
import type { AnswerChart, AnswerData, AnswerItem } from "../answer";
import { locale } from "../i18n";
import { asText } from "./resolve";

/** More bars than this say less than the list. */
const MAX_BARS = 15;

/**
 * "1.234" or "46,7%" ("1,234" or "46.7%" in English) as a number; null for anything that is not an
 * amount ("10:22", "Jhin").
 */
function amount(written: string): number | null {
  const value =
    locale.value === "en" ? written.replace(/[.,]/g, (c) => (c === "." ? "," : ".")) : written;
  if (!/^\d{1,3}(\.\d{3})+(,\d+)?%?$|^\d+(,\d+)?%?$/.test(value)) return null;
  return Number(value.replace(/\.|%/g, "").replace(",", "."));
}

/** Null unless every item is a row, by one column's names and another's numbers. */
export function chartOfList(items: AnswerItem[], data: AnswerData | null): AnswerChart | null {
  if (!data || items.length < 3 || items.length > MAX_BARS || data.rows.length !== items.length)
    return null;
  const amounts = items.map((item) => amount(item.value));
  const isYear = (n: number | null) => n !== null && Number.isInteger(n) && n > 1990 && n < 2100;
  if (amounts.includes(null) || amounts.every(isYear)) return null;
  const column = (fits: (cell: unknown, i: number) => boolean) =>
    data.columns.find((_, c) => data.rows.every((row, i) => fits(row[c], i)));
  const x = column((cell, i) => asText(cell as string) !== "" && items[i]!.label === cell);
  const y = column((cell, i) => typeof cell === "number" && Math.abs(cell - amounts[i]!) < 0.06);
  return x && y ? { type: "bar", x, y: [y], series: null } : null;
}
