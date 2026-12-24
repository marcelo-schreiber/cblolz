// The replay's clock: the game time on screen, and how it moves on its own.
import { useRafFn } from "@vueuse/core";
import { reactive, ref } from "vue";
import type { Timeline } from "./timeline";

const SPEEDS = [10, 30, 60];

export type Playback = ReturnType<typeof usePlayback>;

export function usePlayback(timeline: Timeline, start: number) {
  const t = ref(timeline.clamp(start));
  /** Game seconds per real second. */
  const speed = ref(30);

  function seek(to: number) {
    t.value = timeline.clamp(to);
  }

  /** Moves the time on every frame until paused or the game ends. */
  const {
    isActive: playing,
    pause,
    resume,
  } = useRafFn(
    ({ delta }) => {
      seek(t.value + (delta / 1000) * speed.value);
      if (t.value >= timeline.duration) pause();
    },
    { immediate: false },
  );

  function toggle() {
    if (playing.value) return pause();
    if (t.value >= timeline.duration) t.value = 0;
    resume();
  }

  function cycleSpeed() {
    speed.value = SPEEDS[(SPEEDS.indexOf(speed.value) + 1) % SPEEDS.length]!;
  }

  return reactive({ t, playing, speed, seek, toggle, cycleSpeed });
}
