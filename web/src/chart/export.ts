// "Baixar imagem": the chart as a PNG to share, laid out as a small card: the question as the
// title, what is plotted, the chart, its legend and the source (the data's license asks for it).
// Everything is drawn on a canvas, so nothing here needs the CSP to allow more than it does.

/** One legend entry: its words, its color, and the scatter shape when there is one. */
export interface LegendItem {
  label: string;
  color: string;
  draw?: (g: CanvasRenderingContext2D, x: number, y: number, r: number) => void;
}

/** Width of the image in CSS pixels; the chart is drawn at this width minus the padding. */
export const EXPORT_WIDTH = 1200;
const PAD = 40;
export const EXPORT_INNER = EXPORT_WIDTH - 2 * PAD;

export interface Palette {
  background: string;
  title: string;
  text: string;
  muted: string;
  font: string;
}

/** The page's colors and font, read from the tokens (a canvas cannot use CSS variables). */
export function palette(from: Element): Palette {
  const css = getComputedStyle(from);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    background: v("--color-panel", "#0a1428"),
    title: v("--color-gold-1", "#f0e6d2"),
    text: v("--color-ink", "#f0e6d2"),
    muted: v("--color-ink-2", "#a09b8c"),
    font: v("--font-ui", "Rajdhani, sans-serif"),
  };
}

/** Lines of at most `width` pixels, and at most `max` of them (the last one ends in "…"). */
function wrap(g: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width <= width || !line) {
      line = next;
      continue;
    }
    lines.push(line);
    line = word;
    if (lines.length === max) break;
  }
  if (lines.length < max && line) lines.push(line);
  if (lines.length === max && lines.join(" ").length < text.trim().length) {
    let last = lines[max - 1]!;
    while (last && g.measureText(`${last}…`).width > width) last = last.slice(0, -1);
    lines[max - 1] = `${last}…`;
  }
  return lines;
}

/**
 * The card: `chart` (already drawn, `chartHeight` CSS pixels tall, `dpr` device pixels per CSS
 * pixel) between the title and the legend.
 */
export function compose(
  chart: CanvasImageSource,
  chartHeight: number,
  dpr: number,
  title: string,
  subtitle: string,
  legend: LegendItem[],
  colors: Palette,
): HTMLCanvasElement {
  const probe = document.createElement("canvas").getContext("2d")!;
  probe.font = `700 30px ${colors.font}`;
  const titleLines = wrap(probe, title, EXPORT_INNER, 2);
  const legendRows = legend.length === 0 ? 0 : Math.ceil(legend.length / 4);
  const height =
    PAD + titleLines.length * 38 + 32 + 16 + chartHeight + 16 + legendRows * 28 + 40 + PAD / 2;

  const canvas = document.createElement("canvas");
  canvas.width = EXPORT_WIDTH * dpr;
  canvas.height = height * dpr;
  const g = canvas.getContext("2d")!;
  g.scale(dpr, dpr);
  g.fillStyle = colors.background;
  g.fillRect(0, 0, EXPORT_WIDTH, height);
  g.textBaseline = "top";

  let y = PAD;
  g.font = `700 30px ${colors.font}`;
  g.fillStyle = colors.title;
  for (const line of titleLines) {
    g.fillText(line, PAD, y);
    y += 38;
  }
  g.font = `600 18px ${colors.font}`;
  g.fillStyle = colors.muted;
  g.fillText(subtitle, PAD, y + 4);
  y += 32 + 16;

  g.drawImage(chart, PAD, y, EXPORT_INNER, chartHeight);
  y += chartHeight + 16;

  g.font = `600 16px ${colors.font}`;
  legend.forEach((item, i) => {
    const x = PAD + (i % 4) * (EXPORT_INNER / 4);
    const row = y + Math.floor(i / 4) * 28;
    g.fillStyle = item.color;
    g.strokeStyle = colors.background;
    g.lineWidth = 1.5;
    if (item.draw) item.draw(g, x + 7, row + 9, 6);
    else g.fillRect(x, row + 3, 12, 12);
    g.fillStyle = colors.text;
    g.fillText(item.label, x + 22, row);
  });
  y += legendRows * 28 + 12;

  g.font = `600 14px ${colors.font}`;
  g.fillStyle = colors.muted;
  g.fillText("cblolz · Dados do Leaguepedia, CC BY-SA 3.0", PAD, y);
  return canvas;
}

/** Saves `canvas` as a PNG file named `name`. */
export async function download(canvas: HTMLCanvasElement, name: string): Promise<void> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  // The browser may still be reading the file after the click: keep the URL a while.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
