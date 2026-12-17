// Shapes of the API response and of the replay fixtures (design-proposals/_fixtures).

export type Cell = string | number | boolean | null;

export interface AnswerItem {
  label: string;
  value: string;
}

export interface AskResponse {
  answer: string;
  items: AnswerItem[];
  assumptions: string[];
  data: { columns: string[]; rows: Cell[][] };
  notes: string[];
  /** Proposed with contract 16.1: the one game the result is about, and the moment in it (seconds),
      so the answer can open the replay there. Absent when the rows span many games. */
  game?: { id: string; label: string; t?: number };
}

export type ChartType = 'bar' | 'pie' | 'scatter' | 'line' | 'map';

/** Proposed contract 16.1: the LLM names a chart type and result columns, never values. */
export interface ChartHint {
  type: string;
  x: string;
  y: string[];
  label?: string;
  series?: string;
}

export interface AnswerFixture {
  id: string;
  question: string;
  chartHint: ChartHint | null;
  response: AskResponse;
}

export interface Game {
  id: string;
  tournament: string;
  round_name: string;
  game_in_series: number;
  best_of: number;
  start_time_utc: string;
  duration_seconds: number;
  patch: string;
  blue_team: string;
  red_team: string;
  winner: string;
  /** YouTube link at the game's start (Leaguepedia MatchScheduleGame.VodGameStart), if there is one. */
  vod_game_start?: string;
}

export type Side = 'blue' | 'red';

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
  keystone: string;
  summoner_spells: string[];
}

export interface GameEvent {
  t: number;
  event_type: string;
  subtype: string | null;
  team: string;
  team_id: number;
  killer: string | null;
  victim: string | null;
  assists: string[] | null;
  lane: string | null;
  first_blood: boolean;
  bounty_gold: number | null;
  shutdown_gold: number | null;
  x: number;
  y: number;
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
  item: string;
  item_id: number;
}
