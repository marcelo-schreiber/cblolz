import { mount, tick, unmount } from "svelte";
import type { MountReplay } from "../shared/port";
import { Timeline } from "../shared/timeline";
import Replay from "./Replay.svelte";

export const mountReplay: MountReplay = async (target, { replay, start, label }) => {
  const app = mount(Replay, { target, props: { timeline: new Timeline(replay), start, label } });
  await tick();
  return { root: target, settled: tick, destroy: () => void unmount(app) };
};
