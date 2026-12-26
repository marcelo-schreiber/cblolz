/** Numbers, times and names in Portuguese: how values reach the screen, always as plain text. */

const NUMBER = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2, useGrouping: false });

/** How many decimals a column needs (at most 2): all its numbers show as many, so they line up. */
export function decimalsOf(values: unknown[]): number {
  const places = values.map((v) =>
    typeof v === "number" ? (NUMBER.format(v).split(",")[1]?.length ?? 0) : 0,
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
  return name.replace(/LTA South|CBLOL Cup|\bRound(?= \d)/g, (found) => LOCAL[found]!);
}

/** A cell of the result table. Years and ids stay without thousands separators. */
export function formatCell(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return NUMBER.format(value);
  if (typeof value === "boolean") return value ? "sim" : "não";
  if (typeof value === "string") return localName(value);
  return Array.isArray(value) ? value.map(formatCell).join(", ") : JSON.stringify(value);
}

/** A column of game time in seconds ("Segundo do lance", "Segundos"), not a rate or a second place. */
export function isTimeColumn(name: string): boolean {
  const words = name.replace(/_+/g, " ");
  return (
    /\b(segundos|seconds?)\b|\bsegundo d[aeo]s?\b/i.test(words) &&
    !/\b(por|per) (segundo|second)/i.test(words)
  );
}

/** A cell of a named column: seconds of game time read as m:ss ("14:24", not "864"). */
export function formatValue(column: string, value: unknown, decimals = 0): string {
  if (typeof value !== "number") return formatCell(value);
  if (!isTimeColumn(column)) {
    const minimumFractionDigits = decimals;
    return value.toLocaleString("pt-BR", {
      minimumFractionDigits,
      maximumFractionDigits: 2,
      useGrouping: false,
    });
  }
  return `${value < 0 ? "−" : ""}${clock(Math.abs(value))}`;
}

/** A column name as a header: the model is asked for Portuguese names, this covers snake_case. A
    column of seconds is shown as m:ss, so its header does not say seconds. */
export function columnLabel(name: string): string {
  const label = name.replace(/_+/g, " ").trim() || name;
  if (!isTimeColumn(name)) return label;
  return label
    .replace(/\s*\((em )?segundos\)|\s+em segundos/i, "")
    .replace(/^segundos?(?= d[aeo]s?\b|$)/i, "Tempo");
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

export const num = (v: number, decimals = 0): string =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: decimals, maximumFractionDigits: 2 });

/** 12500 → "12,5 mil". */
export function compact(v: number, decimals?: number): string {
  if (Math.abs(v) < 1000) return num(v, decimals);
  return `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
}

export function signedK(v: number): string {
  const s = (Math.abs(v) / 1000).toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${s}k`;
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const dragonNames: Record<string, string> = {
  Cloud: "Nuvem",
  Mountain: "Montanha",
  Infernal: "Infernal",
  Ocean: "Oceano",
  Hextech: "Hextec",
  Chemtech: "Quimtec",
  Elder: "Ancião",
};

export const roleNames: Record<string, string> = {
  top: "Topo",
  jungle: "Selva",
  mid: "Meio",
  adc: "Atirador",
  support: "Suporte",
};
