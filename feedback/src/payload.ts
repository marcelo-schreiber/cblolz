/**
 * What the site sends: the visitor's verdict and comment, plus the question and the answer exactly
 * as the page showed them. Checked field by field; anything else is refused, never coerced.
 *
 * Lengths are generous (what the API guarantees, with room to grow): the body limit is the real
 * bound on size. Types and characters are strict, because a person reads these rows in a terminal.
 */

export type Verdict = "right" | "wrong";

export interface Item {
  label: string;
  value: string;
}

export interface Data {
  columns: string[];
  rows: unknown[][];
}

export interface Feedback {
  verdict: Verdict;
  comment: string;
  question: string;
  answer: string;
  items: Item[];
  assumptions: string[];
  notes: string[];
  data: Data | null;
}

export const MAX_BODY_BYTES = 32_768;

const MAX = {
  comment: 500,
  question: 500,
  answer: 1_000,
  items: 50,
  label: 200,
  value: 100,
  texts: 10,
  text: 500,
  columns: 100,
  column: 200,
  rows: 50,
} as const;

/**
 * C0 controls other than tab, line feed and carriage return; DEL and C1 controls (terminal escape
 * sequences); the bidirectional marks, overrides and isolates that reorder what a terminal shows;
 * and the Unicode line and paragraph separators.
 */
const FORBIDDEN =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;

function text(value: unknown, max: number, allowEmpty = true): value is string {
  return (
    typeof value === "string" &&
    value.length <= max &&
    (allowEmpty || value.trim() !== "") &&
    !FORBIDDEN.test(value)
  );
}

function texts(value: unknown, count: number, max: number): value is string[] {
  return Array.isArray(value) && value.length <= count && value.every((v) => text(v, max));
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function item(value: unknown): value is Item {
  return record(value) && text(value.label, MAX.label) && text(value.value, MAX.value);
}

/** A cell is any JSON value (DuckDB lists and structs arrive as arrays and objects). */
function cell(value: unknown): boolean {
  if (value === null || typeof value === "number" || typeof value === "boolean") return true;
  if (typeof value === "string") return !FORBIDDEN.test(value);
  if (Array.isArray(value)) return value.every(cell);
  if (record(value)) return Object.entries(value).every(([k, v]) => !FORBIDDEN.test(k) && cell(v));
  return false;
}

function data(value: unknown): value is Data {
  if (!record(value) || !texts(value.columns, MAX.columns, MAX.column)) return false;
  const width = value.columns.length;
  return (
    Array.isArray(value.rows) &&
    value.rows.length <= MAX.rows &&
    value.rows.every((row) => Array.isArray(row) && row.length === width && row.every(cell))
  );
}

export function parseFeedback(body: unknown): Feedback | null {
  if (!record(body)) return null;
  const { verdict, comment, question, answer, items, assumptions, notes } = body;
  const rows = body.data ?? null;
  if (
    (verdict !== "right" && verdict !== "wrong") ||
    !text(comment ?? "", MAX.comment) ||
    !text(question, MAX.question, false) ||
    !text(answer, MAX.answer) ||
    !(Array.isArray(items) && items.length <= MAX.items && items.every(item)) ||
    !texts(assumptions, MAX.texts, MAX.text) ||
    !texts(notes, MAX.texts, MAX.text) ||
    (rows !== null && !data(rows))
  ) {
    return null;
  }
  return {
    verdict,
    comment: ((comment as string | undefined) ?? "").trim(),
    question: question.trim(),
    answer,
    items: items.map((i) => ({ label: i.label, value: i.value })),
    assumptions,
    notes,
    data: rows === null ? null : { columns: rows.columns, rows: rows.rows },
  };
}
