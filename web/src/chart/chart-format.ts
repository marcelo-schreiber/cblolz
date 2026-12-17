// pt-BR numbers and labels for the charts (from the HUD prototype).

const intFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const decFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

export function num(v: number): string {
  return Number.isInteger(v) ? intFmt.format(v) : decFmt.format(v);
}

export function compact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1000) return `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return intFmt.format(v);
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
