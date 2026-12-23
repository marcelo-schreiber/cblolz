// The replay's clock: the game time on screen, and how it moves on its own.
import { reactive, ref, watch } from "vue";
import type { Timeline } from "../shared/timeline";

const SPEEDS = [10, 30, 60];

export type Playback = ReturnType<typeof usePlayback>;

export function usePlayback(timeline: Timeline, start: number) {
  const t = ref(timeline.clamp(start));
  const playing = ref(false);
  /** Game seconds per real second. */
  const speed = ref(30);

  function seek(to: number) {
    t.value = timeline.clamp(to);
  }

  function toggle() {
    if (!playing.value && t.value >= timeline.duration) t.value = 0;
    playing.value = !playing.value;
  }

  function cycleSpeed() {
    speed.value = SPEEDS[(SPEEDS.indexOf(speed.value) + 1) % SPEEDS.length]!;
  }

  // Advances the time on every frame until stopped or the game ends.
  watch(playing, (on, _was, onCleanup) => {
    if (!on) return;
    let last = performance.now();
    const step = (now: number) => {
      seek(t.value + ((now - last) / 1000) * speed.value);
      last = now;
      if (t.value >= timeline.duration) playing.value = false;
      else frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    onCleanup(() => cancelAnimationFrame(frame));
  });

  return reactive({ t, playing, speed, seek, toggle, cycleSpeed });
}
