// The replay's entry point, loaded only when someone opens a replay (it brings PixiJS along).
import type { GameRef } from "../answer";
import { parseReplay } from "./parse";
import { Timeline } from "./timeline";

export { default as Replay } from "./Replay.vue";

/** Seconds of the game shown before a play, so it is seen coming. */
const LEAD_IN = 5;

/** What Replay.vue needs for a game of an answer, or null if `body` is not a replay. */
export function replayProps(body: unknown, game: GameRef) {
  const replay = parseReplay(body);
  if (!replay) return null;
  const start = game.t === null ? 0 : Math.max(0, game.t - LEAD_IN);
  return { timeline: new Timeline(replay), start, label: game.label };
}
