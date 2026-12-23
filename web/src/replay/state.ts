// The replay being shown, and what follows from it at any game time (seconds). One replay is on
// the page at a time: `load` replaces everything below (ES modules export live bindings, so the
// view and the map always read the current one).
import type { GameEvent, Player, PlayerFrame, Replay, TeamFrame } from "./types";

export let game: Replay["game"];
export let players: Player[] = [];
let events: GameEvent[] = [];
let teamFrames: TeamFrame[] = [];
let purchases: Replay["item_purchases"] = [];
export let blueTeamId = 0;
let redTeamId = 0;
export let bluePlayers: Player[] = [];
export let redPlayers: Player[] = [];
export let playerByNick = new Map<string, Player>();
let lastMinute = 0;
export let duration = 0;
let kills: GameEvent[] = [];
/** Events worth a marker on the gold chart (no plates: dozens of them would be noise). */
export let markerEvents: GameEvent[] = [];
/** The kinds of marker event this game had, known from the start: void grubs, Atakhan and others come
    and go with the years, and one that nobody took in the whole game is not worth a counter. */
export let objectives = new Set<string>();
/** Blue side's gold lead per minute (positive = blue ahead). */
export let goldDiff: { minute: number; diff: number }[] = [];

let framesByNick = new Map<string, PlayerFrame[]>();
let firstBuy = new Map<string, number>();
let itemNames = new Map<number, string>();

export function load(replay: Replay): void {
  game = replay.game;
  players = replay.players;
  // Events placed on the map need a position; the few without one stay in the lists.
  events = replay.events;
  teamFrames = replay.team_frames;
  purchases = replay.item_purchases;
  blueTeamId = game.blue_team_id;
  redTeamId = game.red_team_id;
  bluePlayers = players.filter((p) => p.side === "blue");
  redPlayers = players.filter((p) => p.side === "red");
  playerByNick = new Map(players.map((p) => [p.nickname, p]));
  lastMinute = Math.max(...teamFrames.map((f) => f.minute));
  duration = game.duration_seconds;
  kills = events.filter((e) => e.event_type === "kill");
  markerEvents = events.filter((e) => e.event_type !== "turret_plate");
  objectives = new Set(markerEvents.map((e) => e.event_type));
  goldDiff = teamFrames
    .filter((f) => f.team_id === blueTeamId)
    .map((f) => ({ minute: f.minute, diff: f.gold_diff }));
  framesByNick = new Map();
  for (const f of replay.player_frames) {
    const list = framesByNick.get(f.nickname) ?? [];
    list.push(f);
    framesByNick.set(f.nickname, list);
  }
  for (const list of framesByNick.values()) list.sort((a, b) => a.minute - b.minute);
  firstBuy = new Map();
  itemNames = new Map();
  for (const p of purchases) {
    const key = `${p.nickname}:${p.item_id}`;
    if (!firstBuy.has(key)) firstBuy.set(key, p.t);
    if (p.item) itemNames.set(p.item_id, p.item);
  }
}

/**
 * Riot's Data Dragon art, straight from its CDN at the game's own patch (user decision, 2026-12-17;
 * CSP img-src and connect-src allow it). The version and key were checked by parseReplay.
 */
const DDRAGON = "https://ddragon.leagueoflegends.com/cdn";

export function championImage(ddragonKey: string): string | undefined {
  return ddragonKey
    ? `${DDRAGON}/${game.ddragon_version}/img/champion/${ddragonKey}.png`
    : undefined;
}

export function itemImage(id: number): string | undefined {
  return Number.isInteger(id) ? `${DDRAGON}/${game.ddragon_version}/img/item/${id}.png` : undefined;
}

export function mapImage(): string {
  return `${DDRAGON}/${game.ddragon_version}/img/map/map11.png`;
}

export function itemName(id: number): string {
  return itemNames.get(id) ?? `Item ${id}`;
}

export function sideOfTeam(teamId: number | null): "blue" | "red" {
  return teamId === blueTeamId ? "blue" : "red";
}

export function goldDiffAt(t: number): number {
  const m = Math.min(t / 60, lastMinute);
  const a = Math.floor(m);
  const b = Math.min(a + 1, lastMinute);
  const da = goldDiff[a]?.diff ?? 0;
  const db = goldDiff[b]?.diff ?? da;
  return da + (db - da) * (m - a);
}

function teamGoldAt(teamId: number, t: number): number {
  const m = Math.min(Math.round(t / 60), lastMinute);
  return teamFrames.find((f) => f.team_id === teamId && f.minute === m)?.gold ?? 0;
}

export interface PlayerAt {
  player: Player;
  x: number;
  y: number;
  level: number;
  gold: number;
  cs: number;
  dead: boolean;
}

/** Positions interpolated between minute frames (smooth playback); `dead` if killed in the last 12 s. */
export function playersAt(t: number): PlayerAt[] {
  const m = Math.min(t / 60, lastMinute);
  const a = Math.floor(m);
  const k = m - a;
  return players.map((p) => {
    const list = framesByNick.get(p.nickname) ?? [];
    const fa = list[a] ?? list[list.length - 1];
    const fb = list[Math.min(a + 1, list.length - 1)] ?? fa;
    const dead = kills.some((e) => e.victim === p.nickname && e.t <= t && t - e.t < 12);
    if (!fa || !fb) return { player: p, x: 0, y: 0, level: 1, gold: 0, cs: 0, dead };
    return {
      player: p,
      x: fa.x + (fb.x - fa.x) * k,
      y: fa.y + (fb.y - fa.y) * k,
      level: fa.level,
      gold: fa.total_gold,
      cs: fa.cs,
      dead,
    };
  });
}

function eventsUntil(t: number): GameEvent[] {
  return events.filter((e) => e.t <= t);
}

export function killsUntil(t: number): GameEvent[] {
  return kills.filter((e) => e.t <= t);
}

export interface Kda {
  k: number;
  d: number;
  a: number;
}

export function kdaAt(t: number): Map<string, Kda> {
  const out = new Map<string, Kda>(players.map((p) => [p.nickname, { k: 0, d: 0, a: 0 }]));
  for (const e of killsUntil(t)) {
    if (e.killer) {
      const x = out.get(e.killer);
      if (x) x.k++;
    }
    if (e.victim) {
      const x = out.get(e.victim);
      if (x) x.d++;
    }
    for (const a of e.assists ?? []) {
      const x = out.get(a);
      if (x) x.a++;
    }
  }
  return out;
}

export interface TeamTally {
  kills: number;
  towers: number;
  dragons: string[];
  grubs: number;
  heralds: number;
  barons: number;
  inhibitors: number;
  atakhans: number;
  gold: number;
}

export function tallyAt(t: number): { blue: TeamTally; red: TeamTally } {
  const empty = (): TeamTally => ({
    kills: 0,
    towers: 0,
    dragons: [],
    grubs: 0,
    heralds: 0,
    barons: 0,
    inhibitors: 0,
    atakhans: 0,
    gold: 0,
  });
  const blue = empty();
  const red = empty();
  for (const e of eventsUntil(t)) {
    // A death to monsters only is nobody's (team_id null): no side scores it.
    if (e.team_id === null) continue;
    const s = e.team_id === blueTeamId ? blue : red;
    switch (e.event_type) {
      case "kill":
        s.kills++;
        break;
      case "tower":
        s.towers++;
        break;
      case "dragon":
        s.dragons.push(e.subtype ?? "");
        break;
      case "void_grub":
        s.grubs++;
        break;
      case "rift_herald":
        s.heralds++;
        break;
      case "baron":
        s.barons++;
        break;
      case "inhibitor":
        s.inhibitors++;
        break;
      case "atakhan":
        s.atakhans++;
        break;
    }
  }
  blue.gold = teamGoldAt(blueTeamId, t);
  red.gold = teamGoldAt(redTeamId, t);
  return { blue, red };
}

/** Final build items that the player already had at time t (first purchase of that item id). */
export function itemsAt(player: Player, t: number): number[] {
  if (t >= duration) return player.items;
  return player.items.filter((id) => {
    const at = firstBuy.get(`${player.nickname}:${id}`);
    return at !== undefined && at <= t;
  });
}
