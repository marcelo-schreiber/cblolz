// The document of GET /api/games/{id}/replay (api: ReplayService, FixedQuery).

export interface Game {
  id: string;
  tournament: string;
  round_name: string | null;
  game_in_series: number;
  best_of: number | null;
  start_time_utc: string;
  duration_seconds: number;
  patch: string | null;
  blue_team_id: number;
  red_team_id: number;
  blue_team: string;
  red_team: string;
  winner: string;
  /** The broadcast at the game's start (YouTube, `t` in seconds), if there is one. */
  vod_game_start: string | null;
  /** A video of this game alone (older years), if there is one. */
  vod_url: string | null;
  /** The Data Dragon version of the game's patch ("16.17.1"): champion and item art of that time. */
  ddragon_version: string;
}

export type Side = "blue" | "red";

export interface Player {
  player_id: number;
  nickname: string;
  team_id: number;
  team: string;
  side: Side;
  role: string;
  champion: string;
  ddragon_key: string;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  gold: number;
  cs: number;
  damage_to_champions: number;
  vision_score: number;
  items: number[];
  keystone: string | null;
  summoner_spells: string[] | null;
}

export interface GameEvent {
  t: number;
  event_type: string;
  subtype: string | null;
  team: string | null;
  team_id: number | null;
  killer: string | null;
  victim: string | null;
  assists: string[] | null;
  lane: string | null;
  first_blood: boolean;
  bounty_gold: number | null;
  shutdown_gold: number | null;
  x: number | null;
  y: number | null;
}

export interface TeamFrame {
  minute: number;
  team_id: number;
  gold: number;
  gold_diff: number;
}

export interface PlayerFrame {
  minute: number;
  nickname: string;
  team_id: number;
  role: string;
  total_gold: number;
  level: number;
  cs: number;
  x: number;
  y: number;
}

export interface ItemPurchase {
  t: number;
  nickname: string;
  item_id: number;
  item: string | null;
}

export interface Replay {
  game: Game;
  players: Player[];
  events: GameEvent[];
  team_frames: TeamFrame[];
  player_frames: PlayerFrame[];
  item_purchases: ItemPurchase[];
}
