// The document of GET /api/games/{id}/replay (api: ReplayExport): the fields the replay uses, checked
// before anything draws them. Text goes into the page only as text (Vue escapes it); what becomes a
// URL is checked here: icon names, item ids, the art's version and video links.
import * as v from "valibot";

const Text = v.nullable(v.string());
const Amount = v.nullable(v.number());

/**
 * A video on YouTube over https, or null: anything else never becomes a link. Not just any address
 * of the host: YouTube has pages that lead to other sites.
 */
const YouTube = v.fallback(
  v.nullable(
    v.pipe(
      v.string(),
      v.url(),
      v.regex(/^https:\/\/(((www|m)\.)?youtube\.com\/(watch\?|live\/)|youtu\.be\/)[\w?&=-]+$/),
    ),
  ),
  null,
);

const Game = v.object({
  /** As the answers name it; empty in replays made before it existed. */
  label: v.fallback(v.pipe(v.string(), v.maxLength(200)), ""),
  /** The bounds are far above any real game: past them, drawing the replay would freeze the tab. */
  duration_seconds: v.pipe(v.number(), v.gtValue(0), v.maxValue(14_400)),
  blue_team_id: v.number(),
  red_team_id: v.number(),
  blue_team: v.string(),
  red_team: v.string(),
  winner: v.string(),
  /** The broadcast at the game's start (`t` in seconds), if there is one. */
  vod_game_start: YouTube,
  /** A video of this game alone (older years), if there is one. */
  vod_url: YouTube,
  /** The Data Dragon version of the game's patch ("16.17.1"): champion and item art of that time. */
  ddragon_version: v.pipe(v.string(), v.regex(/^\d{1,2}\.\d{1,2}\.\d{1,2}$/)),
});

/** Data Dragon's key: letters and digits ("MonkeyKing"), or nothing. */
const DdragonKey = v.fallback(v.pipe(v.string(), v.regex(/^[A-Za-z0-9]{1,40}$/)), "");
const ItemId = v.pipe(v.number(), v.integer(), v.minValue(1));

const Player = v.object({
  nickname: v.string(),
  side: v.picklist(["blue", "red"]),
  role: v.string(),
  champion: v.string(),
  ddragon_key: DdragonKey,
  kills: v.number(),
  deaths: v.number(),
  assists: v.number(),
  items: v.array(ItemId),
});

/** A ban or a pick; `champion` is null in a missed ban, `nickname` in every ban. */
const DraftStep = v.object({
  action: v.picklist(["ban", "pick"]),
  side: v.picklist(["blue", "red"]),
  champion: Text,
  ddragon_key: DdragonKey,
  nickname: Text,
});

const GameEvent = v.object({
  t: v.number(),
  event_type: v.string(),
  subtype: Text,
  team_id: Amount,
  killer: Text,
  victim: Text,
  assists: v.nullable(v.array(v.string())),
  lane: Text,
  x: Amount,
  y: Amount,
});

const TeamFrame = v.object({
  minute: v.number(),
  team_id: v.number(),
  gold: v.number(),
  gold_diff: v.pipe(v.number(), v.minValue(-1_000_000), v.maxValue(1_000_000)),
});

const PlayerFrame = v.object({
  minute: v.number(),
  nickname: v.string(),
  level: v.number(),
  cs: v.number(),
  x: v.number(),
  y: v.number(),
});

const ItemPurchase = v.object({
  t: v.number(),
  nickname: v.string(),
  item_id: ItemId,
  item: Text,
});

const Replay = v.object({
  game: Game,
  players: v.pipe(v.array(Player), v.length(10)),
  /** In the draft's order; empty in replays made before it existed. */
  draft: v.fallback(v.pipe(v.array(DraftStep), v.length(20)), []),
  events: v.pipe(v.array(GameEvent), v.maxLength(2_000)),
  team_frames: v.pipe(v.array(TeamFrame), v.minLength(1)),
  player_frames: v.array(PlayerFrame),
  item_purchases: v.pipe(v.array(ItemPurchase), v.maxLength(2_000)),
});

export type Replay = v.InferOutput<typeof Replay>;
export type Player = v.InferOutput<typeof Player>;
export type DraftStep = v.InferOutput<typeof DraftStep>;
export type GameEvent = v.InferOutput<typeof GameEvent>;
export type PlayerFrame = v.InferOutput<typeof PlayerFrame>;

/** The replay, or null if the document is not one. */
export function parseReplay(body: unknown): Replay | null {
  const result = v.safeParse(Replay, body);
  return result.success ? result.output : null;
}
