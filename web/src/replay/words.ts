// The replay in words (in the page's language): what the readouts, tooltips and screen readers say.
import { clock, num, signedK } from "../format";
import { lookup, t } from "../i18n";
import type { GameEvent } from "./parse";
import type { PlayerAt, Side, TeamTally, Timeline } from "./timeline";

/** An objective, e.g. "Dragão Montanha", "Torre externa (meio)". */
function objective({ event_type: type, subtype, lane }: GameEvent): string {
  const where = lane ? ` (${lookup("lanes", lane) ?? lane})` : "";
  if (type === "dragon") {
    const name = lookup("dragons", subtype) ?? subtype ?? "";
    return t("replay.dragon", { name }).trim();
  }
  const name = (type === "tower" && lookup("towers", subtype)) || lookup("objectives", type);
  return `${name ?? type}${where}`;
}

/** What happened, where the side already shows. */
export function deed(e: GameEvent): string {
  if (e.event_type !== "kill") return objective(e);
  return `${e.killer ?? t("replay.execution")} ${t("replay.killed")} ${e.victim ?? ""}`.trim();
}

/** One event with its team, for the readouts. */
export function describe(timeline: Timeline, e: GameEvent): string {
  return `${timeline.teamName(timeline.sideOf(e.team_id))}: ${deed(e)}`;
}

/** The score's counters after gold and dragons, in the legend's order. */
const COUNTERS = ["void_grub", "rift_herald", "baron", "atakhan", "tower"] as const;

/** A team's objectives as numbers and words: only the kinds this game had. */
export function counters(timeline: Timeline, tally: TeamTally) {
  return COUNTERS.filter((type) => timeline.objectives.has(type)).map((type) => {
    const n = tally.count(type);
    return { type, n, word: t(`counters.${type}`, n) };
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
export function timeText(timeline: Timeline, at: number): string {
  const lead = goldLead(timeline, at);
  const ahead = lead
    ? t("replay.ahead", { team: lead.team, n: num(Math.round(lead.by)) })
    : t("replay.even");
  return t("replay.timeOf", { t: clock(at), duration: clock(timeline.duration), ahead });
}

/** The gold lead every five minutes (the chart's text alternative). */
export function goldSummary(timeline: Timeline): string {
  const at = (seconds: number) => {
    const lead = goldLead(timeline, seconds);
    return lead ? `${lead.team} ${signedK(lead.by)}` : t("replay.evenShort");
  };
  const parts: string[] = [];
  for (let m = 5; m * 60 <= timeline.duration; m += 5) parts.push(`${m} min: ${at(m * 60)}`);
  parts.push(t("replay.end", { lead: at(timeline.duration), winner: timeline.game.winner }));
  return t("replay.goldSummary", { parts: parts.join("; ") });
}

/** Rough area of Summoner's Rift for a Riot position (0..~15k, origin at the blue base). */
function zoneOf(x: number, y: number): string {
  const sum = x + y;
  if (sum < 5200) return t("zones.blueBase");
  if (sum > 24600) return t("zones.redBase");
  if (x < 2600 || y > 12400) return t("zones.top");
  if (y < 2600 || x > 12400) return t("zones.bot");
  if (Math.abs(x - y) < 1600) return t("zones.mid");
  if (Math.abs(sum - 14900) < 1700) return t("zones.river");
  return t(sum < 14900 ? "zones.blueJungle" : "zones.redJungle");
}

const whereIs = (p: PlayerAt) => (p.dead ? t("replay.dead") : zoneOf(p.x, p.y));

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
