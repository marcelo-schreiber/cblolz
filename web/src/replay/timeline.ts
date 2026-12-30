// One game being replayed, and what follows from it at any game time (seconds). Plain data and
// plain functions of `t`: no framework, no DOM, no globals.
import type { DraftStep, GameEvent, Player, PlayerFrame, Replay } from "./parse";

export type Side = "blue" | "red";

export interface PlayerAt {
  player: Player;
  x: number;
  y: number;
  level: number;
  cs: number;
  /** Killed in the last 12 s. */
  dead: boolean;
}

export interface Kda {
  k: number;
  d: number;
  a: number;
}

/** One stop at the shop: when it began and ended, and what was bought, in order. */
export interface Shopping {
  t: number;
  end: number;
  /** `kept`: still held at the end, not used up, sold or built into another. */
  items: { id: number; kept: boolean }[];
}

export interface TeamTally {
  gold: number;
  dragons: (string | null)[];
  /** How many of each other event type ("kill", "tower", "baron"...) the team has. */
  count(type: string): number;
}

const DEAD_FOR = 12;

/** Purchases this close to the one before are the same stop at the shop. */
const SAME_STOP = 20;

/**
 * Riot's Data Dragon art, straight from its CDN at the game's own patch. The version and the keys
 * were checked by parseReplay.
 */
const DDRAGON = "https://ddragon.leagueoflegends.com/cdn";

/** Items that turn into others without a purchase: as bought, then what they may end as. */
const BECOMES = [
  // The tear's.
  [3004, 3042],
  [3003, 3040],
  [3119, 3121],
  // The stopwatch, broken once used.
  [2420, 2421],
  // The support's, before and since 2024.
  [3850, 3851, 3853],
  [3854, 3855, 3857],
  [3858, 3859, 3860],
  [3862, 3863, 3864],
  [3865, 3866, 3867, 3869, 3870, 3871, 3876, 3877],
  // Boots (2026).
  [3009, 3170],
  [3158, 3171],
  [3006, 3172],
  [3111, 3173],
  [3047, 3174],
  [3020, 3175],
];
const BOUGHT_AS = new Map(
  BECOMES.flatMap(([bought, ...ends]) => ends.map((id) => [id, bought!] as const)),
);

/** Data Dragon only has images of Ornn's upgraded items (ids 7000 and up) from 12.7 on: games of
    earlier patches use that version's. */
function itemArtVersion(id: number, version: string): string {
  const [major = 0, minor = 0] = version.split(".").map(Number);
  const missing = id >= 7000 && id < 8000 && (major < 12 || (major === 12 && minor < 7));
  return missing ? "12.7.1" : version;
}

export class Timeline {
  readonly game: Replay["game"];
  readonly duration: number;
  readonly players: Player[];
  /** The bans and picks in order, or none. */
  readonly draft: DraftStep[];
  /** Events worth a marker on the gold chart (no plates: dozens of them would be noise). */
  readonly markers: GameEvent[];
  /** The kinds of marker this game had: which objectives exist changes over the years. */
  readonly objectives: ReadonlySet<string>;
  /** Blue side's gold lead per minute (positive = blue ahead). */
  readonly goldDiff: { minute: number; diff: number }[];

  private readonly lastMinute: number;
  private readonly teamGold = new Map<string, number>();
  private readonly playerByNick: Map<string, Player>;
  private readonly framesByNick = new Map<string, PlayerFrame[]>();
  private readonly firstBuy = new Map<string, number>();
  private readonly itemNames = new Map<number, string>();
  private readonly shoppingByNick = new Map<string, Shopping[]>();

  constructor(replay: Replay) {
    this.game = replay.game;
    this.duration = replay.game.duration_seconds;
    this.players = replay.players;
    this.draft = replay.draft;
    this.playerByNick = new Map(replay.players.map((p) => [p.nickname, p]));
    this.markers = replay.events.filter((e) => e.event_type !== "turret_plate");
    this.objectives = new Set(this.markers.map((e) => e.event_type));
    this.lastMinute = Math.max(...replay.team_frames.map((f) => f.minute));
    this.goldDiff = replay.team_frames
      .filter((f) => f.team_id === this.game.blue_team_id)
      .map((f) => ({ minute: f.minute, diff: f.gold_diff }));
    for (const f of replay.team_frames) this.teamGold.set(`${f.team_id}:${f.minute}`, f.gold);
    for (const f of replay.player_frames) {
      const list = this.framesByNick.get(f.nickname) ?? [];
      list.push(f);
      this.framesByNick.set(f.nickname, list);
    }
    for (const list of this.framesByNick.values()) list.sort((a, b) => a.minute - b.minute);
    for (const p of replay.item_purchases) {
      const key = `${p.nickname}:${p.item_id}`;
      if (!this.firstBuy.has(key)) this.firstBuy.set(key, p.t);
      if (p.item) this.itemNames.set(p.item_id, p.item);
      this.buy(p.nickname, p.t, p.item_id);
    }
    for (const player of this.players) this.markKept(player);
  }

  private buy(nickname: string, t: number, item: number) {
    const stops = this.shoppingByNick.get(nickname) ?? [];
    this.shoppingByNick.set(nickname, stops);
    const last = stops.at(-1);
    if (last && t - last.end <= SAME_STOP) {
      last.items.push({ id: item, kept: false });
      last.end = t;
    } else stops.push({ t, end: t, items: [{ id: item, kept: false }] });
  }

  /** The latest purchase of each item of the final build: earlier ones went into others. */
  private markKept(player: Player) {
    const purchases = this.shopping(player).flatMap((stop) => stop.items);
    const held = player.items.map((id) => this.boughtAs(player, id));
    for (const bought of purchases.reverse()) {
      const i = held.indexOf(bought.id);
      if (i < 0) continue;
      bought.kept = true;
      held.splice(i, 1);
    }
  }

  /** The id a final item was bought with: its own, unless the player only bought what became it. */
  private boughtAs(player: Player, id: number): number {
    return this.firstBuy.has(`${player.nickname}:${id}`) ? id : (BOUGHT_AS.get(id) ?? id);
  }

  clamp(t: number): number {
    return Math.max(0, Math.min(this.duration, t));
  }

  /* ---------- teams and players ---------- */

  sideOf(teamId: number | null): Side {
    return teamId === this.game.blue_team_id ? "blue" : "red";
  }

  teamName(side: Side): string {
    return side === "blue" ? this.game.blue_team : this.game.red_team;
  }

  player(nickname: string | null): Player | undefined {
    return nickname === null ? undefined : this.playerByNick.get(nickname);
  }

  /* ---------- the game at time t ---------- */

  /** Blue side's gold lead, interpolated between the minutes. */
  goldDiffAt(t: number): number {
    const m = Math.min(t / 60, this.lastMinute);
    const a = Math.floor(m);
    const from = this.goldDiff[a]?.diff ?? 0;
    const to = this.goldDiff[Math.min(a + 1, this.lastMinute)]?.diff ?? from;
    return from + (to - from) * (m - a);
  }

  /** A team's gold, interpolated like the lead: the two totals always differ by it. */
  private goldAt(teamId: number, t: number): number {
    const m = Math.min(t / 60, this.lastMinute);
    const a = Math.floor(m);
    const from = this.teamGold.get(`${teamId}:${a}`) ?? 0;
    const to = this.teamGold.get(`${teamId}:${Math.min(a + 1, this.lastMinute)}`) ?? from;
    return Math.round(from + (to - from) * (m - a));
  }

  /** Positions interpolated between the minute frames, for a smooth playback. */
  playersAt(t: number): PlayerAt[] {
    const m = Math.min(t / 60, this.lastMinute);
    const a = Math.floor(m);
    const dead = new Set(
      this.killsUntil(t)
        .filter((e) => t - e.t < DEAD_FOR)
        .map((e) => e.victim),
    );
    return this.players.map((player) => {
      const list = this.framesByNick.get(player.nickname) ?? [];
      const from = list[a] ?? list[list.length - 1];
      const to = list[Math.min(a + 1, list.length - 1)];
      const now = { player, dead: dead.has(player.nickname) };
      if (!from || !to) return { ...now, x: 0, y: 0, level: 1, cs: 0 };
      return {
        ...now,
        x: from.x + (to.x - from.x) * (m - a),
        y: from.y + (to.y - from.y) * (m - a),
        level: from.level,
        cs: from.cs,
      };
    });
  }

  killsUntil(t: number): GameEvent[] {
    return this.markers.filter((e) => e.event_type === "kill" && e.t <= t);
  }

  kdaAt(t: number): Map<string, Kda> {
    const out = new Map<string, Kda>(this.players.map((p) => [p.nickname, { k: 0, d: 0, a: 0 }]));
    const add = (nickname: string | null, what: keyof Kda) => {
      const kda = out.get(nickname ?? "");
      if (kda) kda[what]++;
    };
    for (const e of this.killsUntil(t)) {
      add(e.killer, "k");
      add(e.victim, "d");
      for (const nickname of e.assists ?? []) add(nickname, "a");
    }
    return out;
  }

  tallyAt(side: Side, t: number): TeamTally {
    const teamId = side === "blue" ? this.game.blue_team_id : this.game.red_team_id;
    // A death to monsters only is nobody's (team_id null): no side scores it.
    const events = this.markers.filter((e) => e.t <= t && e.team_id === teamId);
    return {
      gold: this.goldAt(teamId, t),
      dragons: events.filter((e) => e.event_type === "dragon").map((e) => e.subtype),
      count: (type) => events.filter((e) => e.event_type === type).length,
    };
  }

  /** Final build items that the player already had (first purchase of that item id). One that
      changed without a purchase is shown as bought until the end: when it changed is not known. */
  itemsAt(player: Player, t: number): number[] {
    if (t >= this.duration) return player.items;
    return player.items
      .map((id) => this.boughtAs(player, id))
      .filter((id) => (this.firstBuy.get(`${player.nickname}:${id}`) ?? Infinity) <= t);
  }

  /** Everything a player bought, stop by stop. */
  shopping(player: Player): Shopping[] {
    return this.shoppingByNick.get(player.nickname) ?? [];
  }

  /* ---------- moving between events ---------- */

  /** The next (1) or previous (-1) marker from a time. */
  eventFrom(t: number, direction: 1 | -1): GameEvent | undefined {
    return direction > 0
      ? this.markers.find((e) => e.t > t + 0.5)
      : this.markers.filter((e) => e.t < t - 0.5).at(-1);
  }

  /** The latest marker that has already happened. */
  lastEvent(t: number): GameEvent | undefined {
    return this.markers.filter((e) => e.t <= t).at(-1);
  }

  /** The most dragons either side takes: the score keeps room for them from the start. */
  mostDragons(): number {
    return Math.max(
      this.tallyAt("blue", this.duration).dragons.length,
      this.tallyAt("red", this.duration).dragons.length,
    );
  }

  /* ---------- art and names ---------- */

  itemName(id: number): string {
    return this.itemNames.get(id) ?? `Item ${id}`;
  }

  championImage(of: { ddragon_key: string } | undefined): string {
    return of?.ddragon_key
      ? `${DDRAGON}/${this.game.ddragon_version}/img/champion/${of.ddragon_key}.png`
      : "";
  }

  itemImage(id: number): string {
    return `${DDRAGON}/${itemArtVersion(id, this.game.ddragon_version)}/img/item/${id}.png`;
  }

  mapImage(): string {
    return `${DDRAGON}/${this.game.ddragon_version}/img/map/map11.png`;
  }
}
