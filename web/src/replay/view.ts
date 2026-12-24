// The replay's entry point, loaded only when someone opens a replay (it brings Vue and PixiJS along).
import { createApp } from "vue";
import type { GameRef } from "../answer";
import ReplayScreen from "./ReplayScreen.vue";
import { Timeline } from "./timeline";
import type { Replay } from "./parse";

/** Seconds of the game shown before a play, so it is seen coming. */
const LEAD_IN = 5;

/** Shows a replay in `screen`, in place of what is there. Returns how to stop and remove it. */
export function mountReplay(screen: HTMLElement, replay: Replay, game: GameRef): () => void {
  const app = createApp(ReplayScreen, {
    timeline: new Timeline(replay),
    start: game.t === null ? 0 : Math.max(0, game.t - LEAD_IN),
    label: game.label,
  });
  app.mount(screen);
  return () => app.unmount();
}
