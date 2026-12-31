/** Numbers, times and names in the page's language: how values reach the screen, always as plain
    text. */
import { locale, t } from "./i18n";

const plain = (value: number) =>
  value.toLocaleString(locale.value, { maximumFractionDigits: 2, useGrouping: false });

/** How many decimals a column needs (at most 2): all its numbers show as many, so they line up. */
export function decimalsOf(values: unknown[]): number {
  const places = values.map((v) =>
    typeof v === "number" ? (plain(v).split(/[.,]/)[1]?.length ?? 0) : 0,
  );
  return Math.max(0, ...places);
}

/** Leaguepedia's names of tournaments and stages, as Brazil says them. */
const LOCAL: Record<string, string> = {
  "LTA South": "LTA Sul",
  "CBLOL Cup": "Copa CBLOL",
  Round: "Rodada",
};
export function localName(name: string): string {
  if (locale.value === "en") return name;
  return name.replace(/LTA South|CBLOL Cup|\bRound(?= \d)/g, (found) => LOCAL[found]!);
}

/** The API's words in a game's name ("LOUD x FURIA · CBLOL 2023, rodada 2 · jogo 1"). */
const ENGLISH: Record<string, string> = {
  semana: "week",
  dia: "day",
  rodada: "round",
  jogo: "game",
  "quartas de final": "quarterfinals",
  desempate: "tiebreaker",
};
export function gameName(label: string): string {
  if (locale.value !== "en") return localName(label);
  return label
    .replace(" x ", ` ${t("format.versus")} `)
    .replace(
      /(?<=[,·] )(semana|dia|rodada|jogo|quartas de final|desempate)(?= \d| ·|$)/g,
      (found) => ENGLISH[found]!,
    );
}

/** A cell of the result table. Years and ids stay without thousands separators. */
export function formatCell(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return plain(value);
  if (typeof value === "boolean") return t(value ? "format.yes" : "format.no");
  if (typeof value === "string") return localName(value);
  return Array.isArray(value) ? value.map(formatCell).join(", ") : JSON.stringify(value);
}

/** A column of game time in seconds ("Segundo do lance", "Segundos"), not a rate or a second place. */
export function isTimeColumn(name: string): boolean {
  const words = name.replace(/_+/g, " ");
  return (
    /\b(segundos|seconds)\b|\b(segundo d[aeo]s?|second of)\b/i.test(words) &&
    !/\b(por|per) (segundo|second)/i.test(words)
  );
}

/** A cell of a named column: seconds of game time read as m:ss ("14:24", not "864"). */
export function formatValue(column: string, value: unknown, decimals = 0): string {
  if (typeof value !== "number") return formatCell(value);
  if (!isTimeColumn(column)) {
    const minimumFractionDigits = decimals;
    return value.toLocaleString(locale.value, {
      minimumFractionDigits,
      maximumFractionDigits: 2,
      useGrouping: false,
    });
  }
  return `${value < 0 ? "−" : ""}${clock(Math.abs(value))}`;
}

/** A column name as a header: the model names it, this covers snake_case. A
    column of seconds is shown as m:ss, so its header does not say seconds. */
export function columnLabel(name: string): string {
  const label = name.replace(/_+/g, " ").trim() || name;
  if (!isTimeColumn(name)) return label;
  return label
    .replace(/\s*\((em |in )?(segundos|seconds)\)|\s+(em segundos|in seconds)/i, "")
    .replace(/^(segundos?(?= d[aeo]s?\b|$)|seconds?(?= of\b|$))/i, t("format.time"));
}

/** A column whose every value is a number (nulls aside) is aligned to the right. */
export function isNumericColumn(rows: unknown[][], index: number): boolean {
  const values = rows.map((row) => row[index] ?? null).filter((value) => value !== null);
  return values.length > 0 && values.every((value) => typeof value === "number");
}

/** 42 → "42 s", 95 → "1 min 35 s", 7200 → "2 h". */
export function formatWait(seconds: number): string {
  const two = (n: number, big: string, small: string) =>
    `${Math.floor(n / 60)} ${big}${n % 60 ? ` ${n % 60} ${small}` : ""}`;
  if (seconds < 60) return `${seconds} s`;
  return seconds < 3600 ? two(seconds, "min", "s") : two(Math.floor(seconds / 60), "h", "min");
}

/** What a button that asks says, by what holds it back. */
export function askLabel(busy: boolean, cooldown: number): string {
  if (busy) return t("ask.asking");
  return cooldown > 0 ? t("ask.wait", { time: formatWait(cooldown) }) : t("ask.ask");
}

export const num = (v: number, decimals = 0): string =>
  v.toLocaleString(locale.value, { minimumFractionDigits: decimals, maximumFractionDigits: 2 });

/** 12500 → "12,5 mil" ("12.5k" in English). */
export function compact(v: number, decimals?: number): string {
  if (Math.abs(v) < 1000) return num(v, decimals);
  const n = (v / 1000).toLocaleString(locale.value, { maximumFractionDigits: 1 });
  return t("format.thousand", { n });
}

export function signedK(v: number): string {
  const s = (Math.abs(v) / 1000).toLocaleString(locale.value, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${s}k`;
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
