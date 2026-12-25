// The gold-difference chart (uPlot) with the objective markers. It is also the scrubber: press and
// drag to move the time. Blue side's markers sit in a strip above the plot, red side's below it.
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { clock, signedK } from "../format";
import type { GameEvent } from "./parse";
import { eventIcon } from "./event-icons";
import type { Timeline } from "./timeline";

/** Room for a labelled scale and two marker lanes per side, and the whole replay still fits a
    1440x900 screen. */
const GOLD_HEIGHT = 232;
/** Between a phone's map and its controls. */
const goldHeight = (width: number) => (width < NARROW ? 206 : GOLD_HEIGHT);

/** Height of each marker strip (two lanes: objectives outside, kills next to the plot). */
const MARK_STRIP = 46;

/** Each objective is a badge edged in its side's color, sizes in CSS pixels; those of the same kind
    this close are one badge with how many, and different ones move apart. */
const BADGE = 26;
const SAME_GAP = 28;
/** A phone's plot has no room for every badge near its time: smaller ones, without the most common
    kinds (GoldTimeline.vue leaves them out of its legend; the event list has them all). */
const NARROW = 480;
const SMALL_BADGE = 22;
const MINOR = new Set(["tower", "inhibitor", "void_grub"]);
/** A kill is a tick next to the plot. */
const TICK = { width: 3, height: 10 };

const SIDE_COLOR = { blue: "#3aa0ff", red: "#ff4655" };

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
      this.plot.setSize({ width: host.clientWidth, height: goldHeight(host.clientWidth) }),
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
      stroke: "#b9b3a3",
      grid: { stroke: "#1e2328" },
      font: "600 15px Rajdhani, sans-serif",
    };
    return {
      width: Math.max(200, this.host.clientWidth),
      height: goldHeight(this.host.clientWidth),
      legend: { show: false },
      cursor: { y: false, points: { show: false }, drag: { x: false, y: false, setScale: false } },
      padding: [MARK_STRIP, this.host.clientWidth < NARROW ? 6 : 16, 0, 0],
      scales: { x: { time: false, range: [0, duration / 60] }, y: { range: [-limit, limit] } },
      axes: [
        {
          ...axis,
          ticks: { show: false },
          gap: MARK_STRIP,
          size: MARK_STRIP + 20,
          values: (_u, s) => s.map((v) => `${v}'`),
          incrs: [5, 10],
        },
        {
          ...axis,
          ticks: { stroke: "#3c3c41" },
          splits: () => splits,
          values: (_u, s) => s.map((v) => signedK(v)),
          size: this.host.clientWidth < NARROW ? 48 : 56,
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
    return eventIcon(e.event_type, e.subtype) ?? "";
  }

  private async loadIcons(): Promise<void> {
    const wanted = new Map(this.timeline.markers.map((e) => [this.iconKey(e), e]));
    await Promise.all(
      [...wanted].map(async ([key, e]) => {
        const image = await loadImage(eventIcon(e.event_type, e.subtype));
        if (image) this.icons.set(key, image);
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
    const at = (e: GameEvent) => u.valToPos(e.t / 60, "x", true);
    const narrow = width / px < NARROW;
    const size = (narrow ? SMALL_BADGE : BADGE) * px;
    for (const side of ["blue", "red"] as const) {
      const lane = (away: number) => (side === "blue" ? top - away * px : top + height + away * px);
      const mine = this.timeline.markers.filter((e) => this.timeline.sideOf(e.team_id) === side);
      ctx.fillStyle = ctx.strokeStyle = SIDE_COLOR[side];
      for (const kill of mine.filter((e) => e.event_type === "kill")) {
        const [w, h] = [TICK.width * px, TICK.height * px];
        ctx.fillRect(at(kill) - w / 2, lane(8) - h / 2, w, h);
      }
      const marks = together(
        mine.filter((e) => e.event_type !== "kill" && !(narrow && MINOR.has(e.event_type))),
        (e) => this.iconKey(e),
        at,
        SAME_GAP * px,
      );
      const widths = marks.map(({ n }) => size + (n > 1 ? 7 : 2) * px);
      const lefts = spread(
        marks.map(({ x }) => x - size / 2),
        widths,
        left + width + (narrow ? 4 : 12) * px,
      );
      marks.forEach(({ event, n }, i) => {
        const [x, y] = [lefts[i]! + size / 2, lane(30)];
        ctx.beginPath();
        ctx.arc(x, y, size / 2, 0, 2 * Math.PI);
        ctx.fillStyle = "#010a13";
        ctx.strokeStyle = SIDE_COLOR[side];
        ctx.lineWidth = 1.5 * px;
        ctx.fill();
        ctx.stroke();
        const icon = this.icons.get(this.iconKey(event));
        const inside = size * 0.74;
        if (icon) ctx.drawImage(icon, x - inside / 2, y - inside / 2, inside, inside);
        if (n > 1) this.count(ctx, n, x + size / 2, y + size / 3, px);
      });
    }
    // Who leads above the zero line and who below, in the corners the line reaches last.
    ctx.font = `700 ${15 * px}px Rajdhani, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (const side of ["blue", "red"] as const) {
      ctx.fillStyle = SIDE_COLOR[side];
      const y = side === "blue" ? top + 11 * px : top + height - 10 * px;
      ctx.fillText(this.timeline.teamName(side), left + 8 * px, y);
    }
    ctx.lineWidth = 2 * px;
    const now = u.valToPos(this.t / 60, "x", true);
    // What has not happened yet is shaded, inside the plot only: markers keep full contrast.
    ctx.fillStyle = "#010a1399";
    ctx.fillRect(now, top, left + width - now, height);
    ctx.strokeStyle = "#0ac8b9";
    ctx.beginPath();
    ctx.moveTo(now, top);
    ctx.lineTo(now, top + height);
    ctx.stroke();
    // A handle on the line, with the time on the side with room.
    ctx.fillStyle = "#0ac8b9";
    ctx.beginPath();
    ctx.arc(now, u.valToPos(this.timeline.goldDiffAt(this.t), "y", true), 7 * px, 0, 2 * Math.PI);
    ctx.fill();
    const after = now < left + width * 0.9;
    ctx.font = `700 ${15 * px}px Rajdhani, sans-serif`;
    ctx.textAlign = after ? "left" : "right";
    // Over the lower team's name at the start of the game.
    const y = now - left < 110 * px ? top + height * 0.72 : top + height - 10 * px;
    ctx.fillText(clock(this.t), now + (after ? 8 : -8) * px, y);
    ctx.restore();
  }

  /** How many a badge stands for, on its corner. */
  private count(ctx: CanvasRenderingContext2D, n: number, x: number, y: number, px: number): void {
    ctx.beginPath();
    ctx.arc(x, y, 7 * px, 0, 2 * Math.PI);
    ctx.fillStyle = "#f0e6d2";
    ctx.fill();
    ctx.fillStyle = "#010a13";
    ctx.font = `700 ${12 * px}px Rajdhani, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(n), x, y + px);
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

/** Labels every 500, 1k, 2k, 5k...: two or three lines per side. */
function goldSplits(max: number, limit: number): number[] {
  const step = [500, 1000, 2000, 2500, 5000, 10000, 20000].find((s) => max / s <= 3) ?? 20000;
  const splits: number[] = [];
  for (let v = -Math.floor(limit / step) * step; v <= limit; v += step) splits.push(v);
  return splits;
}

/** Events of a lane, in order: those of the same kind within `gap` of the first are one mark with how many. */
function together(
  events: GameEvent[],
  kind: (e: GameEvent) => string,
  at: (e: GameEvent) => number,
  gap: number,
): { event: GameEvent; n: number; x: number }[] {
  const marks: { event: GameEvent; n: number; first: number; last: number }[] = [];
  for (const event of events) {
    const x = at(event);
    const before = marks.at(-1);
    if (before && kind(before.event) === kind(event) && x - before.first < gap) {
      before.n++;
      before.last = x;
    } else marks.push({ event, n: 1, first: x, last: x });
  }
  return marks.map(({ event, n, first, last }) => ({ event, n, x: (first + last) / 2 }));
}

/** Left edges in order, moved as little as possible so that nothing overlaps or passes `end`. */
function spread(lefts: number[], widths: number[], end: number): number[] {
  // Runs of touching marks, each where its marks would be on average.
  const runs: { widths: number[]; size: number; start: number }[] = [];
  lefts.forEach((left, i) => {
    const size = widths[i]!;
    let run = { widths: [size], size, start: Math.min(left, end - size) };
    for (let last = runs.at(-1); last && last.start + last.size > run.start; last = runs.at(-1)) {
      const [a, b] = [last.widths.length, run.widths.length];
      const size = last.size + run.size;
      const start = (last.start * a + (run.start - last.size) * b) / (a + b);
      run = { widths: [...last.widths, ...run.widths], size, start: Math.min(start, end - size) };
      runs.pop();
    }
    runs.push(run);
  });
  return runs.flatMap(({ widths, start }) => {
    let x = start;
    return widths.map((w) => (x += w) - w);
  });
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
