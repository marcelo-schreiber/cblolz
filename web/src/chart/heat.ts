// The heat map as numbers and as pixels: the counts of the grid smoothed over the map, in flat bands.
import type { AnswerHeatMap } from "../answer";
import { DDRAGON } from "../config";

/** The map of the latest patch in the data. */
export const MAP_IMAGE = `${DDRAGON}/16.17.1/img/map/map11.png`;

/** One hue, from the map's navy to the brightest: more plays, lighter. */
export const BANDS = ["#7a4a12", "#a8671a", "#d68a22", "#f5b544", "#ffe9a8"];
/** Where each band starts, as a share of the busiest spot. */
const STARTS = [0.15, 0.28, 0.42, 0.62, 0.82];
const OPACITY = [0.5, 0.7, 0.84, 0.92, 0.96];

/** Smoothed on a grid this many times finer, or a single play would look like a diamond. */
const FINER = 4;
/** How far a play spreads, in squares of that finer grid (~80 of the game's 15,000 units each). */
const SPREAD = 1.5 * FINER;

/** The counts with each one spread around its square (a Gaussian, one axis at a time). */
function smooth({ size, cells }: AnswerHeatMap): { side: number; values: number[] } {
  const side = size * FINER;
  const fine = new Array<number>(side * side).fill(0);
  cells.forEach((count, i) => {
    const [x, y] = [i % size, Math.floor(i / size)];
    fine[(y * FINER + FINER / 2) * side + x * FINER + FINER / 2] = count;
  });
  const reach = Math.ceil(SPREAD * 3);
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) =>
    Math.exp(-((i - reach) ** 2) / (2 * SPREAD ** 2)),
  );
  const along = (values: number[], step: number, place: (i: number) => number) =>
    values.map((_, i) =>
      weights.reduce((sum, weight, k) => {
        const to = place(i) + k - reach;
        return to < 0 || to >= side ? sum : sum + weight * values[i + (k - reach) * step]!;
      }, 0),
    );
  const rows = along(fine, 1, (i) => i % side);
  return { side, values: along(rows, side, (i) => Math.floor(i / side)) };
}

/** Draws the map, dimmed, and the bands over it, on a square of the canvas. */
export function paint(
  ctx: CanvasRenderingContext2D,
  heat: AnswerHeatMap,
  map: HTMLImageElement | null,
  [left, top, side]: [number, number, number],
) {
  ctx.fillStyle = "#010a13";
  ctx.fillRect(left, top, side, side);
  if (map) {
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.drawImage(map, left, top, side, side);
    // Its greens and blues go to the panels' navy: only the heat has color.
    ctx.globalAlpha = 0.65;
    ctx.globalCompositeOperation = "color";
    ctx.fillStyle = "#16305a";
    ctx.fillRect(left, top, side, side);
    ctx.restore();
  }
  ctx.drawImage(bands(heat), left, top, side, side);
}

/** The bands on a canvas of their own, sharp enough for any screen. */
function bands(heat: AnswerHeatMap): HTMLCanvasElement {
  const { side: size, values } = smooth(heat);
  const most = Math.max(...values);
  const side = 960;
  const canvas = Object.assign(document.createElement("canvas"), { width: side, height: side });
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(side, side);
  const colors = BANDS.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  const at = (x: number, y: number) =>
    values[Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x))]!;
  for (let py = 0; py < side; py++) {
    const y = ((py + 0.5) / side) * size - 0.5;
    const y0 = Math.floor(y);
    for (let px = 0; px < side; px++) {
      const x = ((px + 0.5) / side) * size - 0.5;
      const x0 = Math.floor(x);
      const [fx, fy] = [x - x0, y - y0];
      const value =
        (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) +
        (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
      let band = -1;
      while (band + 1 < STARTS.length && value >= STARTS[band + 1]! * most) band++;
      if (band < 0) continue;
      image.data.set([...colors[band]!, OPACITY[band]! * 255], (py * side + px) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** How far around the pointer plays are counted, as a share of the map's side. */
export const REACH = 0.05;

/** The plays around a spot (0 to 1 from the top left). */
export function around({ size, cells }: AnswerHeatMap, x: number, y: number): number {
  return cells.reduce((sum, count, i) => {
    const dx = ((i % size) + 0.5) / size - x;
    const dy = (Math.floor(i / size) + 0.5) / size - y;
    return Math.hypot(dx, dy) <= REACH ? sum + count : sum;
  }, 0);
}

export const total = ({ cells }: AnswerHeatMap) => cells.reduce((sum, count) => sum + count, 0);
