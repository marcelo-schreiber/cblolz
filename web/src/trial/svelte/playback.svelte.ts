// The replay's clock: the game time on screen, and how it moves on its own.
import type { Timeline } from "../shared/timeline";

const SPEEDS = [10, 30, 60];

export class Playback {
  t = $state(0);
  playing = $state(false);
  /** Game seconds per real second. */
  speed = $state(30);
  readonly duration: number;

  constructor(
    private readonly timeline: Timeline,
    start: number,
  ) {
    this.duration = timeline.duration;
    this.t = timeline.clamp(start);
    $effect(() => {
      if (this.playing) return this.run();
    });
  }

  seek(t: number): void {
    this.t = this.timeline.clamp(t);
  }

  toggle(): void {
    if (!this.playing && this.t >= this.duration) this.t = 0;
    this.playing = !this.playing;
  }

  cycleSpeed(): void {
    this.speed = SPEEDS[(SPEEDS.indexOf(this.speed) + 1) % SPEEDS.length]!;
  }

  /** Advances the time on every frame until stopped or the game ends. */
  private run(): () => void {
    let last = performance.now();
    const step = (now: number) => {
      this.seek(this.t + ((now - last) / 1000) * this.speed);
      last = now;
      if (this.t >= this.duration) this.playing = false;
      else frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }
}
