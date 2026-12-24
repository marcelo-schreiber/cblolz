// The gold-difference chart (uPlot) with the objective markers. It is also the scrubber: press and
// drag to move the time. Blue side's markers sit in a strip above the plot, red side's below it.
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { signedK } from "./format";
import type { GameEvent } from "./parse";
import { eventIcon } from "./event-icons";
import type { Timeline } from "./timeline";

/** Room for a labelled scale and two marker lanes per side, and the whole replay still fits a
    1440x900 screen. */
export const GOLD_HEIGHT = 166;

/** Height of each marker strip (two lanes: objectives outside, kills next to the plot). */
const MARK_STRIP = 28;

/** Icon sizes in CSS pixels: a lane fits 14 px, the kills' one a little less. */
const ICON = 15;
const KILL_ICON = 10;

/** The swords take the killer's side color; every other icon has its own. */
const KILL_COLOR = { blue: "#3aa0ff", red: "#ff4655" };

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
  private alive = true;
  /** The markers' pictures, once loaded. */
  private readonly icons = new Map<string, CanvasImageSource>();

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
    void this.loadIcons();
  }

  setTime(t: number): void {
    this.t = t;
    this.plot.redraw(false, false);
  }

  destroy(): void {
    this.alive = false;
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

  private iconKey(e: GameEvent): string {
    if (e.event_type === "kill") return KILL_COLOR[this.timeline.sideOf(e.team_id)];
    return eventIcon(e.event_type, e.subtype) ?? "";
  }

  private async loadIcons(): Promise<void> {
    const wanted = new Map(this.timeline.markers.map((e) => [this.iconKey(e), e]));
    await Promise.all(
      [...wanted].map(async ([key, e]) => {
        const image = await loadImage(eventIcon(e.event_type, e.subtype));
        if (image) this.icons.set(key, e.event_type === "kill" ? painted(image, key) : image);
      }),
    );
    if (this.alive) this.plot.redraw(false, false);
  }

  /** The markers, and the playhead over the plot. */
  private draw(u: uPlot): void {
    const { ctx } = u;
    const { left, top, width, height } = u.bbox;
    const px = window.devicePixelRatio || 1;
    ctx.save();
    ctx.lineWidth = 2 * px;
    ctx.imageSmoothingQuality = "high";
    for (const e of this.timeline.markers) {
      const icon = this.icons.get(this.iconKey(e));
      if (!icon) continue;
      const kill = e.event_type === "kill";
      const size = (kill ? KILL_ICON : ICON) * px;
      const lane = (kill ? 7 : 20) * px;
      const blue = this.timeline.sideOf(e.team_id) === "blue";
      const x = u.valToPos(e.t / 60, "x", true);
      const y = blue ? top - lane : top + height + lane;
      ctx.drawImage(icon, Math.round(x - size / 2), Math.round(y - size / 2), size, size);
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

/** A picture ready to draw, or null if it does not load: the chart works without it. */
async function loadImage(url: string | undefined): Promise<HTMLImageElement | null> {
  if (!url) return null;
  const image = new Image();
  image.src = url;
  return image.decode().then(
    () => image,
    () => null,
  );
}

/** The picture's shape in one color. */
function painted(image: HTMLImageElement, color: string): CanvasImageSource {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return image;
  ctx.drawImage(image, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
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
