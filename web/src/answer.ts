/**
 * What POST /api/ask answers, and its check: an LLM chose much of it, so each field is checked
 * before the page uses it. A broken extra (a chart, a list) is dropped; without an answer there is
 * nothing to show.
 */
import * as v from "valibot";

const Strings = v.array(v.string());

/** A list without the entries that do not fit. */
export const listOf = <T extends v.GenericSchema>(entry: T) =>
  v.pipe(
    v.array(v.unknown()),
    v.transform((list) =>
      list.flatMap((value) => {
        const result = v.safeParse(entry, value);
        return result.success ? [result.output] : [];
      }),
    ),
  );

/** The API sends at most 50 rows; many more would freeze the tab. */
const Data = v.object({
  columns: Strings,
  rows: v.pipe(v.array(v.array(v.unknown())), v.maxLength(200)),
});

/** One line of a list answer: a name and its number, already formatted ("46,7%"). */
const Item = v.object({ label: v.string(), value: v.string() });

/** A type and column names of `data`, never values: the browser draws the rows. */
const Chart = v.object({
  type: v.picklist(["bar", "line", "pie", "scatter"]),
  x: v.string(),
  y: v.pipe(Strings, v.minLength(1)),
  series: v.nullish(v.string(), null),
});

/** How many plays fell in each square of the map, row by row from its top left. */
const HeatMap = v.pipe(
  v.object({
    size: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100)),
    cells: v.array(v.pipe(v.number(), v.integer(), v.minValue(0))),
  }),
  v.check(({ size, cells }) => cells.length === size * size && cells.some((count) => count > 0)),
);

/** A games.id: letters, digits and underscores (it goes into a URL path). */
export const GameId = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_]{1,64}$/));

/** A game an answer row is about: its name from the data and, for a play, its second. */
export const Game = v.object({
  id: GameId,
  label: v.pipe(v.string(), v.maxLength(200)),
  t: v.nullish(v.pipe(v.number(), v.integer(), v.minValue(0)), null),
  vod: v.fallback(v.boolean(), false),
});

/** `column` holds the game ids (not shown); `rows` has one entry per row of `data`. */
const Games = v.object({ column: v.string(), rows: v.array(Game) });

const Fields = v.object({
  answer: v.string(),
  items: v.fallback(listOf(Item), []),
  assumptions: v.fallback(Strings, []),
  data: v.nullish(Data, null),
  /** What a limit cut from the result, in the answer's language. */
  notes: v.fallback(Strings, []),
  chart: v.fallback(v.nullable(Chart), null),
  /** Where on the map the plays happened: the rows are then the counts by region. */
  heatMap: v.fallback(v.nullish(HeatMap, null), null),
  /** What to send to share the answer (api: ShareTokens); null where sharing is off. */
  share: v.fallback(v.nullable(v.string()), null),
  /** Which game each row is about, when the rows name games (the replay opens from them). */
  games: v.fallback(v.nullable(Games), null),
});

/** The whole answer: a chart or games that do not match the rows are dropped. */
export const Answer = v.pipe(
  Fields,
  v.transform((answer) => {
    const { data, chart, games } = answer;
    const has = (...names: (string | null)[]) =>
      names.every((name) => name === null || data?.columns.includes(name));
    return {
      ...answer,
      chart: data && chart && has(chart.x, ...chart.y, chart.series) ? chart : null,
      games:
        data && games && has(games.column) && games.rows.length === data.rows.length ? games : null,
    };
  }),
);

export type AskResponse = v.InferOutput<typeof Answer>;
export type AnswerData = v.InferOutput<typeof Data>;
export type AnswerItem = v.InferOutput<typeof Item>;
export type AnswerChart = v.InferOutput<typeof Chart>;
export type AnswerHeatMap = v.InferOutput<typeof HeatMap>;
export type GameRef = v.InferOutput<typeof Game>;

/** The answer, or null if the body is not one. */
export function parseAskResponse(body: unknown): AskResponse | null {
  const result = v.safeParse(Answer, body);
  return result.success ? result.output : null;
}
