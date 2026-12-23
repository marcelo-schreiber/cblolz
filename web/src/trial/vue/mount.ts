import { createApp, nextTick } from "vue";
import type { MountReplay } from "../shared/port";
import { Timeline } from "../shared/timeline";
import Replay from "./Replay.vue";

export const mountReplay: MountReplay = async (target, { replay, start, label }) => {
  const app = createApp(Replay, { timeline: new Timeline(replay), start, label });
  app.mount(target);
  await nextTick();
  return { root: target, settled: () => nextTick(), destroy: () => app.unmount() };
};
