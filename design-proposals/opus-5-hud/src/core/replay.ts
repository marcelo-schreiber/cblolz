// Derives the replay state at any game time (seconds) from the fixtures.
import {
  blueTeamId,
  events,
  game,
  lastMinute,
  playerFrames,
  players,
  purchases,
  redTeamId,
  teamFrames,
} from './fixtures';
import type { GameEvent, Player, PlayerFrame } from './types';

export const duration = game.duration_seconds;

export const kills = events.filter((e) => e.event_type === 'kill');
/** Events worth a marker on the gold chart (no plates: 54 of them would be noise). */
export const objectiveEvents = events.filter(
  (e) => e.event_type !== 'kill' && e.event_type !== 'turret_plate',
);
export const markerEvents = events.filter((e) => e.event_type !== 'turret_plate');

/** Blue side's gold lead per minute (positive = blue ahead). */
export const goldDiff: { minute: number; diff: number }[] = teamFrames
  .filter((f) => f.team_id === blueTeamId)
  .map((f) => ({ minute: f.minute, diff: f.gold_diff }));

export function goldDiffAt(t: number): number {
  const m = Math.min(t / 60, lastMinute);
  const a = Math.floor(m);
  const b = Math.min(a + 1, lastMinute);
  const da = goldDiff[a]?.diff ?? 0;
  const db = goldDiff[b]?.diff ?? da;
  return da + (db - da) * (m - a);
}

export function teamGoldAt(teamId: number, t: number): number {
  const m = Math.min(Math.round(t / 60), lastMinute);
  return teamFrames.find((f) => f.team_id === teamId && f.minute === m)?.gold ?? 0;
}

const framesByNick = new Map<string, PlayerFrame[]>();
for (const f of playerFrames) {
  const list = framesByNick.get(f.nickname) ?? [];
  list.push(f);
  framesByNick.set(f.nickname, list);
}
for (const list of framesByNick.values()) list.sort((a, b) => a.minute - b.minute);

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
    const fa = list[a] ?? list[list.length - 1]!;
    const fb = list[Math.min(a + 1, list.length - 1)] ?? fa;
    const dead = kills.some((e) => e.victim === p.nickname && e.t <= t && t - e.t < 12);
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

export function eventsUntil(t: number): GameEvent[] {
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
    if (e.killer) out.get(e.killer)!.k++;
    if (e.victim) out.get(e.victim)!.d++;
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
    const s = e.team_id === blueTeamId ? blue : red;
    switch (e.event_type) {
      case 'kill':
        s.kills++;
        break;
      case 'tower':
        s.towers++;
        break;
      case 'dragon':
        s.dragons.push(e.subtype ?? '');
        break;
      case 'void_grub':
        s.grubs++;
        break;
      case 'rift_herald':
        s.heralds++;
        break;
      case 'baron':
        s.barons++;
        break;
      case 'inhibitor':
        s.inhibitors++;
        break;
      case 'atakhan':
        s.atakhans++;
        break;
    }
  }
  blue.gold = teamGoldAt(blueTeamId, t);
  red.gold = teamGoldAt(redTeamId, t);
  return { blue, red };
}

/** Final build items that the player already had at time t (first purchase of that item id). */
const firstBuy = new Map<string, number>();
for (const p of purchases) {
  const key = `${p.nickname}:${p.item_id}`;
  if (!firstBuy.has(key)) firstBuy.set(key, p.t);
}

export function itemsAt(player: Player, t: number): number[] {
  if (t >= duration) return player.items;
  return player.items.filter((id) => {
    const at = firstBuy.get(`${player.nickname}:${id}`);
    return at !== undefined && at <= t;
  });
}

export function latestPurchase(nick: string, t: number) {
  let last: (typeof purchases)[number] | undefined;
  for (const p of purchases) if (p.nickname === nick && p.t <= t) last = p;
  return last;
}
