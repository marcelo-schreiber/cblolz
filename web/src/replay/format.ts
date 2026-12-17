// Event words for the replay, in pt-BR.
import { dragonNames } from "../chart/chart-format";

export { clock, compact, dragonNames, num, roleNames, signedK } from "../chart/chart-format";

export const laneNames: Record<string, string> = { top: "topo", mid: "meio", bot: "inferior" };

export const towerNames: Record<string, string> = {
  outer: "externa",
  inner: "interna",
  base: "da base",
  nexus: "do Nexus",
};

/** Short pt-BR label of an event, e.g. "Dragão Montanha", "Torre externa (meio)". */
export function eventLabel(type: string, subtype: string | null, lane: string | null): string {
  switch (type) {
    case "kill":
      return "Abate";
    case "dragon":
      return `Dragão ${dragonNames[subtype ?? ""] ?? subtype ?? ""}`.trim();
    case "void_grub":
      return "Larva do Vazio";
    case "rift_herald":
      return "Arauto";
    case "baron":
      return "Barão";
    case "atakhan":
      return "Atakhan";
    case "tower":
      return `Torre ${towerNames[subtype ?? ""] ?? ""}${lane ? ` (${laneNames[lane] ?? lane})` : ""}`.trim();
    case "inhibitor":
      return `Inibidor${lane ? ` (${laneNames[lane] ?? lane})` : ""}`;
    case "turret_plate":
      return "Placa";
    default:
      return type;
  }
}

/** Riot map coordinates (0..~15k, origin at the blue base) to 0..1 from the map's top-left. */
const MAP_MIN = -120;
const MAP_MAX_X = 14870;
const MAP_MAX_Y = 14980;

export function mapToUnit(x: number, y: number): [number, number] {
  return [(x - MAP_MIN) / (MAP_MAX_X - MAP_MIN), 1 - (y - MAP_MIN) / (MAP_MAX_Y - MAP_MIN)];
}
