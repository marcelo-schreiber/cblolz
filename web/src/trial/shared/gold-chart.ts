// The gold-difference chart (uPlot) with the objective markers. It is also the scrubber: press and
// drag to move the time. Blue side's markers sit in a strip above the plot, red side's below it.
import uPlot from "uplot";
import { signedK } from "../../replay/format";
import type { GameEvent } from "../../replay/types";
import { drawMark, markColor } from "./marks";
import type { Timeline } from "./timeline";

/** Room for a labelled scale and two marker lanes per side, and the whole replay still fits a
    1440x900 screen. */
export const GOLD_HEIGHT = 166;

/** Height of each marker strip (two lanes: objectives outside, kills next to the plot). */
const MARK_STRIP = 28;

export interface GoldChartHandlers {
  /** A press or a drag: go to this time (and to this event, if a marker was pressed). */
  seek(t: number, event: GameEvent | null): void;
  /** The marker under the mouse, or null. */
  hover(event: GameEvent | null): void;
}

export class GoldChart {
  private readonly plot: uPlot;
  private readonly sizer: ResizeObserver;
  private t = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly timeline: Timeline,
    private readonly on: GoldChartHandlers,
  ) {
    const { goldDiff, duration } = timeline;
    const data: uPlot.AlignedData = [
      goldDiff.map((d) => Math.min(d.minute, duration / 60)),
      goldDiff.map((d) => Math.max(0, d.diff)),
      goldDiff.map((d) => Math.min(0, d.diff)),
      goldDiff.map((d) => d.diff),
    ];
    this.plot = new uPlot(this.options(), data, host);
    this.sizer = new ResizeObserver(() =>
      this.plot.setSize({ width: host.clientWidth, height: GOLD_HEIGHT }),
    );
    this.sizer.observe(host);
    this.listen();
  }

  setTime(t: number): void {
    this.t = t;
    this.plot.redraw(false, false);
  }

  destroy(): void {
    this.sizer.disconnect();
    this.plot.destroy();
  }

  private options(): uPlot.Options {
    const { goldDiff, duration } = this.timeline;
    const max = Math.max(...goldDiff.map((d) => Math.abs(d.diff)), 500);
    const limit = max * 1.1;
    const splits = goldSplits(max, limit);
    const axis = {
      stroke: "#a09b8c",
      grid: { stroke: "#1e2328" },
      font: "13px Rajdhani, sans-serif",
    };
    return {
      width: Math.max(200, this.host.clientWidth),
      height: GOLD_HEIGHT,
      legend: { show: false },
      cursor: { y: false, points: { show: false }, drag: { x: false, y: false, setScale: false } },
      padding: [MARK_STRIP, 10, 0, 0],
      scales: { x: { time: false, range: [0, duration / 60] }, y: { range: [-limit, limit] } },
      axes: [
        {
          ...axis,
          ticks: { show: false },
          gap: MARK_STRIP,
          size: MARK_STRIP + 18,
          values: (_u, s) => s.map((v) => `${v}'`),
          incrs: [5],
        },
        {
          ...axis,
          ticks: { stroke: "#3c3c41" },
          splits: () => splits,
          values: (_u, s) => s.map((v) => signedK(v)),
          size: 52,
        },
      ],
      // Fills per side without strokes, and one line for the difference: no doubled zero line.
      series: [
        {},
        { stroke: "transparent", fill: "#3aa0ff55", width: 0, points: { show: false } },
        { stroke: "transparent", fill: "#ff465555", width: 0, points: { show: false } },
        { stroke: "#f0e6d2", width: 1.5, points: { show: false } },
      ],
      hooks: { draw: [(u) => this.draw(u)] },
    };
  }

  /** The markers, and the playhead over the plot. */
  private draw(u: uPlot): void {
    const { ctx } = u;
    const { left, top, width, height } = u.bbox;
    const px = window.devicePixelRatio || 1;
    ctx.save();
    ctx.lineWidth = 2 * px;
    for (const e of this.timeline.markers) {
      const blue = this.timeline.sideOf(e.team_id) === "blue";
      const lane = (e.event_type === "kill" ? 7 : 19) * px;
      ctx.fillStyle = ctx.strokeStyle = markColor(e, blue);
      drawMark(
        ctx,
        e,
        u.valToPos(e.t / 60, "x", true),
        blue ? top - lane : top + height + lane,
        px,
      );
    }
    const now = u.valToPos(this.t / 60, "x", true);
    // What has not happened yet is shaded, inside the plot only: markers keep full contrast.
    ctx.fillStyle = "#010a1399";
    ctx.fillRect(now, top, left + width - now, height);
    ctx.strokeStyle = "#0ac8b9";
    ctx.beginPath();
    ctx.moveTo(now, top);
    ctx.lineTo(now, top + height);
    ctx.stroke();
    ctx.restore();
  }

  /** Mouse seeks on press. Touch waits: a tap seeks, a horizontal drag scrubs, and a vertical swipe
      scrolls the page without moving the time. */
  private listen(): void {
    const { host } = this;
    let dragging = false;
    let touch: { x: number; y: number } | null = null;
    const stop = () => {
      touch = null;
      dragging = false;
    };
    host.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "mouse") {
        dragging = true;
        host.setPointerCapture(ev.pointerId);
        this.press(ev);
      } else touch = { x: ev.clientX, y: ev.clientY };
    });
    host.addEventListener("pointermove", (ev) => {
      if (touch) {
        const intent = touchIntent(ev.clientX - touch.x, ev.clientY - touch.y);
        if (intent !== "wait") touch = null;
        if (intent === "scrub") {
          host.setPointerCapture(ev.pointerId);
          dragging = true;
        }
      }
      if (dragging) this.on.seek(this.timeAt(ev), null);
      else if (ev.pointerType === "mouse") this.on.hover(this.markerAt(ev));
    });
    host.addEventListener("pointerup", (ev) => {
      if (touch) this.press(ev);
      stop();
    });
    host.addEventListener("pointercancel", stop);
  }

  private press(ev: PointerEvent): void {
    const marker = this.markerAt(ev);
    this.on.seek(marker ? marker.t : this.timeAt(ev), marker);
  }

  private timeAt(ev: PointerEvent): number {
    const box = this.plot.over.getBoundingClientRect();
    return this.plot.posToVal(Math.max(0, Math.min(box.width, ev.clientX - box.left)), "x") * 60;
  }

  private markerAt(ev: PointerEvent): GameEvent | null {
    const box = this.plot.over.getBoundingClientRect();
    const y = ev.clientY - box.top;
    return nearestMarker(
      this.timeline,
      Math.max(0, Math.min(box.width, ev.clientX - box.left)),
      y < 0 ? "blue" : y > box.height ? "red" : null,
      (t) => this.plot.valToPos(t / 60, "x"),
    );
  }
}

/** Labels every 500, 1k, 2k, 5k...: two or three lines per side. */
export function goldSplits(max: number, limit: number): number[] {
  const step = [500, 1000, 2000, 2500, 5000, 10000, 20000].find((s) => max / s <= 3) ?? 20000;
  const splits: number[] = [];
  for (let v = -Math.floor(limit / step) * step; v <= limit; v += step) splits.push(v);
  return splits;
}

export function touchIntent(dx: number, dy: number): "wait" | "scroll" | "scrub" {
  if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) return "scroll";
  return Math.abs(dx) > 8 ? "scrub" : "wait";
}

/** The marker nearest to x: within 8 px over the plot (any side), 12 px in a side's own strip. */
export function nearestMarker(
  timeline: Timeline,
  x: number,
  strip: "blue" | "red" | null,
  toX: (t: number) => number,
): GameEvent | null {
  let best: GameEvent | null = null;
  let distance = strip ? 12 : 8;
  for (const e of timeline.markers) {
    if (strip && timeline.sideOf(e.team_id) !== strip) continue;
    const d = Math.abs(toX(e.t) - x);
    if (d < distance) {
      distance = d;
      best = e;
    }
  }
  return best;
}
