/** Numbers, times and names in Portuguese: how values reach the screen, always as plain text. */

const NUMBER = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2, useGrouping: false });

/** A cell of the result table. Years and ids stay without thousands separators. */
export function formatCell(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return NUMBER.format(value);
  if (typeof value === "boolean") return value ? "sim" : "não";
  if (typeof value === "string") return value;
  return Array.isArray(value) ? value.map(formatCell).join(", ") : JSON.stringify(value);
}

/** A column name as a header: the model is asked for Portuguese names, this covers snake_case. */
export function columnLabel(name: string): string {
  return name.replace(/_+/g, " ").trim() || name;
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

const GROUPED = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

export const num = (v: number): string => GROUPED.format(v);

/** 12500 → "12,5 mil". */
export function compact(v: number): string {
  if (Math.abs(v) < 1000) return num(v);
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
