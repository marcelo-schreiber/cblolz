// The replay in words (pt-BR): what the readouts, tooltips and screen readers say.
import { clock, dragonNames, num, signedK } from "../format";
import type { GameEvent } from "./parse";
import type { PlayerAt, Side, TeamTally, Timeline } from "./timeline";

const laneNames: Record<string, string> = { top: "topo", mid: "meio", bot: "inferior" };

const towerNames: Record<string, string> = {
  outer: "externa",
  inner: "interna",
  base: "da base",
  nexus: "do Nexus",
};

const objectiveNames: Record<string, string> = {
  void_grub: "Larva do Vazio",
  rift_herald: "Arauto",
  baron: "Barão",
  atakhan: "Atakhan",
};

/** An objective, e.g. "Dragão Montanha", "Torre externa (meio)". */
function objective({ event_type: type, subtype, lane }: GameEvent): string {
  const where = lane ? ` (${laneNames[lane] ?? lane})` : "";
  if (type === "dragon") return `Dragão ${dragonNames[subtype ?? ""] ?? subtype ?? ""}`.trim();
  if (type === "tower") return `Torre ${towerNames[subtype ?? ""] ?? ""}${where}`.trim();
  if (type === "inhibitor") return `Inibidor${where}`;
  return objectiveNames[type] ?? type;
}

export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/** What happened, where the side already shows. */
export function deed(e: GameEvent): string {
  if (e.event_type !== "kill") return objective(e);
  return `${e.killer ?? "execução"} abateu ${e.victim ?? ""}`.trim();
}

/** One event with its team, for the readouts. */
export function describe(timeline: Timeline, e: GameEvent): string {
  return `${timeline.teamName(timeline.sideOf(e.team_id))}: ${deed(e)}`;
}

/** The score's counters after gold and dragons, in the legend's order. */
const COUNTERS = [
  { type: "void_grub", one: "larva", many: "larvas" },
  { type: "rift_herald", one: "arauto", many: "arautos" },
  { type: "baron", one: "barão", many: "barões" },
  { type: "atakhan", one: "atakhan", many: "atakhan" },
  { type: "tower", one: "torre", many: "torres" },
];

/** A team's objectives as numbers and words: only the kinds this game had. */
export function counters(timeline: Timeline, tally: TeamTally) {
  return COUNTERS.filter((c) => timeline.objectives.has(c.type)).map(({ type, one, many }) => {
    const n = tally.count(type);
    return { type, n, word: plural(n, one, many) };
  });
}

/** Who leads in gold and by how much. */
export function goldLead(timeline: Timeline, t: number) {
  const diff = timeline.goldDiffAt(t);
  if (diff === 0) return null;
  const side: Side = diff > 0 ? "blue" : "red";
  return { side, team: timeline.teamName(side), by: Math.abs(diff) };
}

/** The time and who leads, for screen readers. */
export function timeText(timeline: Timeline, t: number): string {
  const lead = goldLead(timeline, t);
  const ahead = lead
    ? `${lead.team} na frente por ${num(Math.round(lead.by))} de ouro`
    : "ouro igual";
  return `${clock(t)} de ${clock(timeline.duration)}; ${ahead}`;
}

/** The gold lead every five minutes (the chart's text alternative). */
export function goldSummary(timeline: Timeline): string {
  const at = (t: number) => {
    const lead = goldLead(timeline, t);
    return lead ? `${lead.team} ${signedK(lead.by)}` : "igual";
  };
  const parts: string[] = [];
  for (let m = 5; m * 60 <= timeline.duration; m += 5) parts.push(`${m} min: ${at(m * 60)}`);
  parts.push(`final: ${at(timeline.duration)}, vitória da ${timeline.game.winner}`);
  return `Vantagem de ouro: ${parts.join("; ")}.`;
}

/** Rough area of Summoner's Rift for a Riot position (0..~15k, origin at the blue base). */
function zoneOf(x: number, y: number): string {
  const sum = x + y;
  if (sum < 5200) return "base azul";
  if (sum > 24600) return "base vermelha";
  if (x < 2600 || y > 12400) return "rota superior";
  if (y < 2600 || x > 12400) return "rota inferior";
  if (Math.abs(x - y) < 1600) return "rota do meio";
  if (Math.abs(sum - 14900) < 1700) return "rio";
  return sum < 14900 ? "selva azul" : "selva vermelha";
}

const whereIs = (p: PlayerAt) => (p.dead ? "morto" : zoneOf(p.x, p.y));

/** Where everyone is (the map's text alternative). */
export function whereText(timeline: Timeline, t: number): string {
  const players = timeline.playersAt(t);
  const team = (side: Side) =>
    `${timeline.teamName(side)}: ${players
      .filter((p) => p.player.side === side)
      .map((p) => `${p.player.nickname} ${whereIs(p)}`)
      .join(", ")}.`;
  return `${team("blue")} ${team("red")}`;
}

/** The champion under the pointer on the map. */
export function championTip(timeline: Timeline, nickname: string | null, t: number): string {
  const at = timeline.playersAt(t).find((p) => p.player.nickname === nickname);
  if (!at) return "";
  const { player } = at;
  return `${player.nickname} (${player.champion}, ${timeline.teamName(player.side)}) · ${whereIs(at)}`;
}

/** The game's video, and whether it opens at time t. */
export function video(timeline: Timeline, t: number): { href: string; atMoment: boolean } | null {
  const { vod_game_start, vod_url } = timeline.game;
  const moment = vod_game_start && vodAt(vod_game_start, t);
  if (moment) return { href: moment, atMoment: true };
  const href = vod_url ?? vod_game_start;
  return href ? { href, atMoment: false } : null;
}

/**
 * The broadcast at game time t: the video's game-start offset plus t (approximate: pauses shift it).
 * Null if the link does not say, in seconds, when the game starts.
 */
function vodAt(url: string, t: number): string | null {
  const u = new URL(url);
  const start = /^(\d+)s?$/.exec(u.searchParams.get("t") ?? "")?.[1];
  if (!start) return null;
  u.searchParams.set("t", String(Math.max(0, Math.floor(Number(start) + t))));
  return u.toString();
}
