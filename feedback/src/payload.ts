/**
 * What the site sends: the visitor's verdict and comment, plus the question and the answer exactly
 * as the page showed them. Checked field by field; anything else is refused, never coerced.
 *
 * Lengths are generous (what the API guarantees, with room to grow): the body limit is the real
 * bound on size. Types and characters are strict, because a person reads these rows in a terminal.
 */

import * as v from "valibot";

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

/** What the rows of an answer may take once written as JSON (1e20 comes back as 21 digits). */
const MAX_DATA_CHARS = MAX_BODY_BYTES;

/** Far deeper than any list or struct of the database. */
const MAX_DEPTH = 10;

/**
 * Control characters other than tab, line feed and carriage return (terminal escape sequences);
 * what shows nothing or reorders the text, which would hide from a person what a program reads
 * (zero-width characters, bidirectional marks, tags, variation selectors); and the Unicode line and
 * paragraph separators. Allowed: the joiner (U+200D) and the selector (U+FE0F) of ordinary emoji.
 */
const FORBIDDEN = /(?![\t\n\r\u200d])[\p{Cc}\p{Cf}\u2028\u2029\ufe00-\ufe0e\u{e0000}-\u{e0fff}]/u;

const text = (max: number) =>
  v.pipe(
    v.string(),
    v.maxLength(max),
    v.check((value) => !FORBIDDEN.test(value)),
  );
const texts = (count: number, max: number) => v.pipe(v.array(text(max)), v.maxLength(count));

/**
 * A cell is any JSON value (DuckDB lists and structs arrive as arrays and objects). Not a schema of
 * its own: a recursive union would try each level of a nested array twice, 2^depth times in all.
 */
function clean(value: unknown, depth = 0): boolean {
  if (typeof value === "string") return !FORBIDDEN.test(value);
  if (typeof value !== "object" || value === null) return true;
  if (depth === MAX_DEPTH) return false;
  return Object.entries(value).every(
    ([key, child]) => !FORBIDDEN.test(key) && clean(child, depth + 1),
  );
}

const Data = v.pipe(
  v.object({
    columns: texts(MAX.columns, MAX.column),
    rows: v.pipe(
      v.array(
        v.array(
          v.pipe(
            v.unknown(),
            v.check((cell) => clean(cell)),
          ),
        ),
      ),
      v.maxLength(MAX.rows),
    ),
  }),
  v.check(({ columns, rows }) => rows.every((row) => row.length === columns.length)),
  v.check((data) => JSON.stringify(data).length <= MAX_DATA_CHARS),
);

const Feedback = v.object({
  verdict: v.picklist(["right", "wrong"]),
  comment: v.pipe(v.nullish(text(MAX.comment), ""), v.trim()),
  question: v.pipe(text(MAX.question), v.trim(), v.nonEmpty()),
  answer: text(MAX.answer),
  items: v.pipe(
    v.array(v.object({ label: text(MAX.label), value: text(MAX.value) })),
    v.maxLength(MAX.items),
  ),
  assumptions: texts(MAX.texts, MAX.text),
  notes: texts(MAX.texts, MAX.text),
  data: v.nullish(Data, null),
});

export type Feedback = v.InferOutput<typeof Feedback>;

export function parseFeedback(body: unknown): Feedback | null {
  const result = v.safeParse(Feedback, body, { abortEarly: true });
  return result.success ? result.output : null;
}
