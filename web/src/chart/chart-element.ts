// The answer's chart (roadmap 16.1), ported from the HUD prototype: uPlot charts inside a Lit
// element (uPlot's CSS is adopted into the shadow root, so the page's CSP needs no inline style).
// uPlot has no pie, so the pie is drawn on a canvas. The answer map (16.3) comes with the replay.
import { LitElement, css, html, nothing, svg, unsafeCSS, type PropertyValues } from "lit";
import uPlot from "uplot";
import uplotCss from "uplot/dist/uPlot.min.css?inline";
import { columnLabel } from "../format";
import { clock, compact, num, roleNames } from "./chart-format";
import { DRAGON_PT, SERIES } from "./colors";
import { EXPORT_INNER, compose, download, palette, type LegendItem } from "./export";
import { asNumber, asText, type Cell, type ResolvedChart } from "./resolve";

type Shape = {
  glyph: string;
  draw: (g: CanvasRenderingContext2D, x: number, y: number, r: number) => void;
};
const poly = (g: CanvasRenderingContext2D, pts: [number, number][]) => {
  g.beginPath();
  pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.closePath();
  g.fill();
  g.stroke();
};
/** Scatter marker per series: shape and color together (WCAG 1.4.1). */
const SHAPES: Shape[] = [
  {
    glyph: "●",
    draw: (g, x, y, r) => (g.beginPath(), g.arc(x, y, r, 0, Math.PI * 2), g.fill(), g.stroke()),
  },
  {
    glyph: "■",
    draw: (g, x, y, r) =>
      poly(g, [
        [x - r, y - r],
        [x + r, y - r],
        [x + r, y + r],
        [x - r, y + r],
      ]),
  },
  {
    glyph: "◆",
    draw: (g, x, y, r) =>
      poly(g, [
        [x, y - r * 1.3],
        [x + r * 1.3, y],
        [x, y + r * 1.3],
        [x - r * 1.3, y],
      ]),
  },
  {
    glyph: "▲",
    draw: (g, x, y, r) =>
      poly(g, [
        [x, y - r * 1.3],
        [x + r * 1.2, y + r],
        [x - r * 1.2, y + r],
      ]),
  },
  {
    glyph: "▼",
    draw: (g, x, y, r) =>
      poly(g, [
        [x - r * 1.2, y - r],
        [x + r * 1.2, y - r],
        [x, y + r * 1.3],
      ]),
  },
  {
    glyph: "⬢",
    draw: (g, x, y, r) =>
      poly(
        g,
        Array.from(
          { length: 6 },
          (_, i) =>
            [
              x + r * 1.2 * Math.cos((i * Math.PI) / 3),
              y + r * 1.2 * Math.sin((i * Math.PI) / 3),
            ] as [number, number],
        ),
      ),
  },
];

/** Columns holding seconds of game time are read as m:ss ("14:24", not "864"). */
const SECONDS = /segundo|second/i;
/** Whole steps only: no "2.5" minutes on an axis. */
const WHOLE = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];

/** The series palette, never a team color (DESIGN.md). */
const seriesColor = (k: number): string => SERIES[k % SERIES.length] ?? "#0ac8b9";

const TYPE_PT: Record<string, string> = {
  bar: "barras",
  line: "linha",
  scatter: "dispersão",
  pie: "pizza",
  map: "mapa",
};

/** Below this width a bar chart is drawn as horizontal bars: vertical labels collide on phones. */
const NARROW = 720;
const AXIS = {
  stroke: "#a09b8c",
  grid: { stroke: "#1e2328", width: 1 },
  ticks: { stroke: "#3c3c41", width: 1 },
  font: "14px Rajdhani, sans-serif",
};

export class CzChart extends LitElement {
  static override properties = {
    chart: { attribute: false },
    readout: { state: true },
    narrow: { state: true },
    spoken: { state: true },
  };
  /** Announced only for keyboard and tap picks; mouse hover updates the visible readout silently. */
  declare spoken: string;
  declare narrow: boolean;
  private sizer: ResizeObserver | null = null;
  declare chart: ResolvedChart | null;
  /** The picked row in words: hover, tap and the arrow keys all write here, so no value needs a mouse. */
  declare readout: string;
  private pick: number | null = null;
  /** Rows in the order of the plotted data (scatter sorts by x). */
  private order: Cell[][] = [];
  /** A line chart split by a series column: one x per index, one line per group. */
  private pivot: { xs: number[]; groups: string[]; values: (number | null)[][] } | null = null;
  private plot: uPlot | null = null;
  private ro: ResizeObserver | null = null;

  static override styles = [
    unsafeCSS(uplotCss),
    css`
      :host {
        display: block;
        color: var(--color-ink);
      }
      .box {
        width: 100%;
        min-height: 340px;
      }
      .map {
        width: 100%;
        max-width: 560px;
        aspect-ratio: 1;
        margin: 0 auto;
        border: 1px solid var(--color-gold-4);
      }
      .donut {
        display: grid;
        grid-template-columns: minmax(180px, 280px) minmax(0, 380px);
        gap: 24px;
        align-items: center;
      }
      @media (max-width: 560px) {
        .donut {
          grid-template-columns: 1fr;
        }
      }
      canvas.pie {
        width: 100%;
        aspect-ratio: 1;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 6px;
      }
      li {
        display: grid;
        grid-template-columns: 12px 1fr auto;
        gap: 10px;
        align-items: center;
        font-size: 16px;
        padding: 4px 0;
        border-bottom: 1px solid var(--color-line-2);
      }
      li b {
        font-variant-numeric: tabular-nums;
        color: var(--color-gold-1);
      }
      .sw {
        width: 12px;
        height: 12px;
      }
      .box:focus-visible,
      .map:focus-visible {
        outline: 2px solid var(--color-hex);
        outline-offset: 3px;
      }
      .map {
        cursor: pointer;
      }
      .map canvas {
        display: block;
      }
      @media (max-width: 760px) {
        .readout,
        .gb-legend,
        li {
          font-size: 15px;
        }
      }
      .readout {
        min-height: 1.45em;
        margin: 10px 0 0;
        padding: 6px 10px;
        font: 600 15px/1.45 var(--font-ui);
        color: var(--color-gold-1);
        background: #010a13aa;
        border-left: 3px solid var(--color-hex);
        font-variant-numeric: tabular-nums;
      }
      .readout.hint {
        color: var(--color-ink-2);
        border-left-color: var(--color-line-2);
      }
      .hbars,
      .gbars {
        margin: 0;
      }
      .gb-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 14px;
        margin-bottom: 10px;
        font: 600 14px var(--font-ui);
        color: var(--color-ink-2);
      }
      .gbars dl {
        margin: 0;
        display: grid;
        grid-template-columns: minmax(80px, 30%) 1fr auto;
        gap: 2px 10px;
        align-items: center;
        font: 600 15px var(--font-ui);
      }
      .gbars dt {
        grid-column: 1 / -1;
        margin-top: 8px;
        color: var(--color-gold-1);
        font-weight: 700;
      }
      .gbars dd {
        display: contents;
      }
      .gbars dd .gb {
        grid-column: 1 / 3;
        width: 100%;
        height: 12px;
      }
      .gbars dd b {
        color: var(--color-gold-1);
        font-variant-numeric: tabular-nums;
      }
      .hbars ol {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 2px;
      }
      .hbars li {
        position: relative;
        display: grid;
        grid-template-columns: 34% 1fr auto;
        align-items: center;
        height: 30px;
        font: 600 15px var(--font-ui);
      }
      .hb {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
      }
      .hb-bar {
        fill: #0ac8b955;
        stroke: #0ac8b9;
        stroke-width: 0.3;
      }
      .hb-l {
        position: relative;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        padding-right: 6px;
      }
      .hb-v {
        position: relative;
        grid-column: 3;
        color: var(--color-gold-1);
        font-variant-numeric: tabular-nums;
      }
      .sr {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      /* The legend only names series: clicking it must not hide one (it could not be undone by keyboard). */
      /* The shape glyph in the label is the legend mark, colored like its points; no swatch. */
      .u-legend .u-marker {
        display: none;
      }
      /* With live: false uPlot leaves the x series out of the legend, so row i + 1 is series i. */
      ${unsafeCSS(SERIES.map((c, i) => `.u-legend .u-series:nth-child(${i + 1}) .u-label{color:${c}}`).join(""))}
      .plot-wrap {
        position: relative;
      }
      .tip {
        position: absolute;
        z-index: 3;
        transform: translate(-50%, calc(-100% - 14px));
        display: grid;
        gap: 2px;
        min-width: 140px;
        max-width: 260px;
        padding: 8px 12px;
        background: var(--color-panel);
        border: 1px solid var(--color-gold-3);
        font: 600 14px/1.35 var(--font-ui);
        color: var(--color-ink-2);
        pointer-events: none;
        white-space: nowrap;
      }
      .tip.below {
        transform: translate(-50%, 14px);
      }
      .tip b {
        color: var(--color-gold-1);
        font-size: 15px;
      }
      .tip[hidden] {
        display: none;
      }
      .axis-cap {
        margin: 0 0 4px;
        font: 600 14px var(--font-ui);
        color: var(--color-ink-2);
      }
      .u-legend .u-series {
        pointer-events: none;
      }
      .u-legend {
        font: 600 14px var(--font-ui);
        color: var(--color-ink-2);
      }
      .u-legend .u-marker {
        border-radius: 0;
      }
    `,
  ];

  constructor() {
    super();
    this.chart = null;
    this.readout = "";
    this.narrow = false;
    this.spoken = "";
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Measured before the first drawing, so a narrow column never shows the vertical chart first and
    // then swaps it (the viewport is only a guess for a chart that is not displayed yet).
    this.narrow = (this.clientWidth || window.innerWidth - 80) < NARROW;
    this.sizer = new ResizeObserver(() => {
      if (this.clientWidth === 0) return; // hidden (a replay is open): keep what was drawn
      const narrow = this.clientWidth < NARROW;
      if (narrow !== this.narrow) this.narrow = narrow;
    });
    this.sizer.observe(this);
  }

  /** Whole-number values (titles, kills) get whole-number ticks: halves rounded to "5, 5, 4, 4". */
  private wholeY(c: ResolvedChart): { incrs?: number[] } {
    const whole = c.rows.every((r) => c.y.every((i) => Number.isInteger(asNumber(r[i]!))));
    return whole ? { incrs: WHOLE } : {};
  }

  /** Pie colors: dragon names keep the replay's dragon colors; anything else uses the palette. */
  private sliceColor(label: string, i: number): string {
    return DRAGON_PT[label] ?? seriesColor(i);
  }

  /** Bars for more than one series (two y columns, or a series column): one group per category,
      every value printed, with a legend. Horizontal, so it works at any width. */
  private groupedBars(c: ResolvedChart) {
    const cats = [...new Set(c.rows.map((r) => asText(r[c.label ?? c.x]!)))];
    const groups =
      c.series !== null
        ? [...new Set(c.rows.map((r) => asText(r[c.series!]!)))]
        : c.y.map((i) => columnLabel(c.columns[i]!));
    const value = (cat: string, k: number): number | null => {
      if (c.series !== null) {
        const row = c.rows.find(
          (r) => asText(r[c.label ?? c.x]!) === cat && asText(r[c.series!]!) === groups[k],
        );
        return row ? asNumber(row[c.y[0]!]!) : null;
      }
      const row = c.rows.find((r) => asText(r[c.label ?? c.x]!) === cat);
      return row ? asNumber(row[c.y[k]!]!) : null;
    };
    const max = Math.max(1, ...cats.flatMap((cat) => groups.map((_, k) => value(cat, k) ?? 0)));
    const sw = (k: number) =>
      svg`<rect x="0" y="0" width="10" height="10" fill=${seriesColor(k)} />`;
    return html`<figure class="gbars">
      <figcaption class="gb-legend">
        ${groups.map((g, k) => html`<span><svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">${sw(k)}</svg> ${roleNames[g] ?? g}</span>`)}
      </figcaption>
      <dl>
        ${cats.map(
          (cat) =>
            html`<dt>${roleNames[cat] ?? cat}</dt>
              ${groups.map((g, k) => {
                const v = value(cat, k);
                return html`<dd>
                  <span class="sr">${roleNames[g] ?? g}: </span>
                  <svg
                    class="gb"
                    viewBox="0 0 100 10"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    ${svg`<rect x="0" y="1" width=${((v ?? 0) / max) * 100} height="8" fill=${seriesColor(k)} />`}
                  </svg>
                  <b>${v == null ? "—" : num(v)}</b>
                </dd>`;
              })}`,
        )}
      </dl>
    </figure>`;
  }

  /** Horizontal bars in SVG: every name and value is printed, nothing needs hover. */
  private hbars(c: ResolvedChart) {
    const yi = c.y[0]!;
    const vals = c.rows.map((r) => asNumber(r[yi]!));
    const max = Math.max(...vals, 0) || 1;
    const rowH = 30;
    const labelW = 34; // percent of the width for names
    return html`<figure class="hbars">
      <figcaption class="sr">
        ${columnLabel(c.columns[yi]!)} por ${columnLabel(c.columns[c.label ?? c.x]!)}
      </figcaption>
      <ol>
        ${c.rows.map((r, i) => {
          const w = (vals[i]! / max) * (100 - labelW - 14);
          return html`<li>
            <svg viewBox="0 0 100 ${rowH}" preserveAspectRatio="none" class="hb" aria-hidden="true">
              ${svg`<rect x="${labelW}" y="6" width="${w}" height="${rowH - 12}" class="hb-bar" />`}
            </svg>
            <span class="hb-l">${asText(r[c.label ?? c.x]!)}</span>
            <b class="hb-v">${num(vals[i]!)}</b>
          </li>`;
        })}
      </ol>
    </figure>`;
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has("chart")) {
      this.pick = null;
      this.readout = "";
    }
  }

  private hint(): string {
    return "Passe o mouse, toque ou use ← → para ver cada valor.";
  }

  /** Help and announcements for screen readers; sighted users get the tooltip at the point. */
  private readoutLine() {
    return html`<p class="sr" id="chart-help">${this.hint()}</p>
      <p class="sr" aria-live="polite">${this.spoken}</p>`;
  }

  /** The tooltip: the picked row in words, next to its point (CSSOM positioning, CSP-safe). */
  private placeTip(i: number): void {
    const tip = this.renderRoot.querySelector<HTMLElement>(".tip");
    const wrap = this.renderRoot.querySelector<HTMLElement>(".plot-wrap");
    if (!tip || !wrap || !this.readout) return;
    let pos: [number, number] | null = null;
    const c = this.chart!;
    if (this.plot) {
      const u = this.plot;
      const over = u.over.getBoundingClientRect();
      const box = wrap.getBoundingClientRect();
      let xv: number | undefined;
      let yv: number | null | undefined;
      if (c.type === "scatter") {
        const row = this.order[i]!;
        xv = asNumber(row[c.x]!);
        yv = asNumber(row[c.y[0]!]!);
      } else {
        xv = u.data[0][i];
        for (let s = 1; s < u.data.length && yv == null; s++) yv = u.data[s]![i];
      }
      if (xv != null && yv != null)
        pos = [
          u.valToPos(xv, "x") + over.left - box.left,
          u.valToPos(yv, "y") + over.top - box.top,
        ];
    }
    if (!pos) return;
    const [head, ...rest] = this.readout.split(" · ");
    const b = document.createElement("b");
    b.textContent = head ?? "";
    tip.replaceChildren(
      b,
      ...rest.map((line) => Object.assign(document.createElement("span"), { textContent: line })),
    );
    tip.hidden = false;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.max(half, Math.min(wrap.clientWidth - half, pos[0]))}px`;
    tip.style.top = `${pos[1]}px`;
    tip.classList.toggle("below", pos[1] < tip.offsetHeight + 16);
  }

  private hideTip = () => {
    const tip = this.renderRoot.querySelector<HTMLElement>(".tip");
    if (tip) tip.hidden = true;
  };

  /** One row as text: its name, then the plotted columns (the map shows every column but x and y). */
  private describe(row: Cell[]): string {
    const c = this.chart!;
    const val = (i: number): string => {
      const v = row[i]!;
      if (typeof v === "number") return SECONDS.test(c.columns[i]!) ? clock(v) : num(v);
      return roleNames[asText(v)] ?? asText(v);
    };
    let lead =
      c.type === "line" ? `${columnLabel(c.columns[c.x]!)} ${val(c.x)}` : val(c.label ?? c.x);
    if (c.series !== null) lead += ` (${val(c.series)})`;
    const parts = [lead];
    if (c.type === "scatter") parts.push(`${columnLabel(c.columns[c.x]!)}: ${val(c.x)}`);
    for (const i of c.y) parts.push(`${columnLabel(c.columns[i]!)}: ${val(i)}`);
    return parts.join(" · ");
  }

  private show(i: number): void {
    const c = this.chart;
    if (c && this.pivot) {
      const pv = this.pivot;
      if (i < 0 || i >= pv.xs.length) return;
      this.pick = i;
      const parts = pv.groups.map(
        (g, k) =>
          `${roleNames[g] ?? g}: ${pv.values[k]![i] == null ? "—" : num(pv.values[k]![i]!)}`,
      );
      this.readout = `${columnLabel(c.columns[c.x]!)} ${num(pv.xs[i]!)} · ${parts.join(" · ")}`;
      this.placeTip(i);
      return;
    }
    const row = this.order[i];
    if (!row) return;
    this.pick = i;
    this.readout = this.describe(row);
    this.placeTip(i);
  }

  /** Moves the pick to row i and puts the chart's cursor (or the map's highlight) on it. */
  private goTo(i: number): void {
    this.show(i);
    this.spoken = this.readout;
    const u = this.plot;
    if (!u) return;
    if (this.chart?.type === "scatter") {
      u.redraw(false, false);
      return;
    }
    const x = u.data[0][i]!;
    let y: number | null | undefined = null;
    for (let s = 1; s < u.data.length && y == null; s++) y = u.data[s]![i];
    if (y == null) return;
    u.setCursor({ left: u.valToPos(x, "x"), top: u.valToPos(y, "y") });
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return; // browser shortcuts (Alt+← is Back)
    const n = this.pivot ? this.pivot.xs.length : this.order.length;
    if (n === 0) return;
    const cur = this.pick;
    let i: number;
    if (e.key === "ArrowRight" || e.key === "ArrowUp")
      i = cur === null ? 0 : Math.min(n - 1, cur + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown")
      i = cur === null ? 0 : Math.max(0, cur - 1);
    else if (e.key === "Home") i = 0;
    else if (e.key === "End") i = n - 1;
    else return;
    e.preventDefault();
    this.goTo(i);
  };

  override render() {
    const c = this.chart;
    if (!c) return html``;
    if (c.type === "pie") {
      const yi = c.y[0]!;
      const total = c.rows.reduce((a, r) => a + asNumber(r[yi]!), 0);
      return html`<div class="donut">
        <canvas
          class="pie"
          role="img"
          aria-label="Pizza: ${columnLabel(c.columns[yi]!)} por ${columnLabel(c.columns[c.x]!)}; os valores estão na legenda."
          aria-describedby="pie-legend"
        ></canvas>
        <ul id="pie-legend">
          ${c.rows.map(
            (r, i) =>
              html`<li>
                <svg class="sw" viewBox="0 0 12 12" aria-hidden="true">
                  ${svg`<rect x="2" y="2" width="8" height="8" transform="rotate(45 6 6)" fill=${this.sliceColor(asText(r[c.x]!), i)} />`}</svg
                ><span>${asText(r[c.x]!)}</span
                ><b>${num(asNumber(r[yi]!))} · ${Math.round((asNumber(r[yi]!) / total) * 100)}%</b>
              </li>`,
          )}
        </ul>
      </div>`;
    }
    if (c.type === "bar" && (c.y.length > 1 || c.series !== null)) return this.groupedBars(c);
    if (c.type === "bar" && this.narrow) return this.hbars(c);
    const caption =
      c.type === "line" && this.narrow && c.y.length === 1
        ? html`<p class="axis-cap">${columnLabel(c.columns[c.y[0]!]!)}</p>`
        : nothing;
    return html`${caption}
      <div class="plot-wrap" @pointerleave=${this.hideTip}>
        <div
          class="box"
          tabindex="0"
          role="group"
          aria-roledescription="gráfico"
          aria-label="Gráfico de ${TYPE_PT[c.type]}: ${c.y.map((i) => columnLabel(c.columns[i]!)).join(", ")} por ${columnLabel(c.columns[c.x]!)}"
          aria-describedby="chart-help"
          @keydown=${this.onKey}
          @blur=${this.hideTip}
        ></div>
        <div class="tip" hidden aria-hidden="true"></div>
      </div>
      ${this.readoutLine()}`;
  }

  protected override updated(changed: PropertyValues): void {
    // Only a new chart rebuilds; a new readout must not tear the plot down.
    if (!changed.has("chart") && !changed.has("narrow")) return;
    this.teardown();
    const c = this.chart;
    if (!c) return;
    this.order =
      c.type === "scatter"
        ? [...c.rows].sort((a, b) => asNumber(a[c.x]!) - asNumber(b[c.x]!))
        : c.rows;
    this.pivot = null;
    if (c.type === "line" && c.series !== null) {
      const xs = [...new Set(c.rows.map((r) => asNumber(r[c.x]!)))].sort((a, b) => a - b);
      const groups = [...new Set(c.rows.map((r) => asText(r[c.series!]!)))];
      const values = groups.map((g) =>
        xs.map((x) => {
          const row = c.rows.find((r) => asNumber(r[c.x]!) === x && asText(r[c.series!]!) === g);
          return row ? asNumber(row[c.y[0]!]!) : null;
        }),
      );
      this.pivot = { xs, groups, values };
    }
    if (c.type === "pie") {
      this.donut(this.renderRoot.querySelector<HTMLCanvasElement>("canvas")!, c);
      return;
    }
    const box = this.renderRoot.querySelector<HTMLElement>(".box");
    if (!box) return; // horizontal bars: plain SVG, nothing to build
    const w = Math.max(200, box.clientWidth);
    this.plot = new uPlot(this.opts(c, w), this.data(c), box);
    const over = this.plot.over;
    if (c.type === "scatter") {
      // Nearest point in both x and y (uPlot's cursor index looks at x only and named the wrong player).
      const yi = c.y[0]!;
      const pickAt = (e: PointerEvent) => {
        const u = this.plot!;
        let best = -1;
        let bestD = 24 * 24;
        this.order.forEach((r, i) => {
          const dx = u.valToPos(asNumber(r[c.x]!), "x") - e.offsetX;
          const dy = u.valToPos(asNumber(r[yi]!), "y") - e.offsetY;
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        });
        if (best >= 0 && best !== this.pick) {
          this.show(best);
          if (e.type === "pointerdown") this.spoken = this.readout;
          u.redraw(false, false);
        }
      };
      over.addEventListener("pointermove", pickAt);
      over.addEventListener("pointerdown", pickAt);
    } else {
      // A tap moves the cursor too (touch screens have no hover).
      over.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse") return;
        this.plot?.setCursor({ left: e.offsetX, top: e.offsetY });
        this.spoken = this.readout;
      });
    }
    // Canvas text is drawn once: redraw when the web font is ready, or labels stay in the fallback.
    // fonts.ready doesn't promise the canvas faces: load the exact ones, then redraw the axes.
    void Promise.all(
      ["500 14px Rajdhani", "600 13px Rajdhani", "700 13px Rajdhani"].map((f) =>
        document.fonts.load(f),
      ),
    ).then(() => this.plot?.redraw(false, true));
    this.ro = new ResizeObserver(() =>
      this.plot?.setSize({ width: Math.max(200, box.clientWidth), height: 340 }),
    );
    this.ro.observe(box);
  }

  private data(c: ResolvedChart): uPlot.AlignedData {
    const yi = c.y[0]!;
    if (c.type === "bar") return [c.rows.map((_, i) => i), c.rows.map((r) => asNumber(r[yi]!))];
    if (c.type === "line" && this.pivot) return [this.pivot.xs, ...this.pivot.values];
    if (c.type === "line")
      return [
        c.rows.map((r) => asNumber(r[c.x]!)),
        ...c.y.map((i) => c.rows.map((r) => asNumber(r[i]!))),
      ];
    // scatter: one shared, sorted x; each series has its y where it owns the row, null elsewhere
    const sorted = [...c.rows].sort((a, b) => asNumber(a[c.x]!) - asNumber(b[c.x]!));
    // same group order as opts(): first appearance in the result rows
    const groups =
      c.series === null
        ? [columnLabel(c.columns[yi]!)]
        : [...new Set(c.rows.map((r) => asText(r[c.series!]!)))];
    return [
      sorted.map((r) => asNumber(r[c.x]!)),
      ...groups.map((g) =>
        sorted.map((r) =>
          c.series === null || asText(r[c.series]!) === g ? asNumber(r[yi]!) : null,
        ),
      ),
    ];
  }

  /** @param narrow the phone variant (the export always draws the wide one) */
  private opts(c: ResolvedChart, width: number, narrow = this.narrow): uPlot.Options {
    const yi = c.y[0]!;
    const base = {
      width,
      height: 340,
      // No drag-to-zoom: it had no visible reset.
      cursor: { points: { size: 8 }, drag: { x: false, y: false, setScale: false } },
      // live: false keeps the legend to names; values go to the readout (no "--" while idle).
      // Shown whenever there are two or more series.
      legend: {
        show:
          c.type === "scatter" || (c.type === "line" && (c.y.length > 1 || this.pivot !== null)),
        live: false,
      },
      hooks: {
        setCursor: [
          (u: uPlot) => {
            // Scatter picks the nearest point in x and y itself (the cursor index is x only).
            if (c.type === "scatter") return;
            const i = u.cursor.idx;
            if (i != null) this.show(i);
          },
        ],
      },
    };
    if (c.type === "bar") {
      const labels = c.rows.map((r) => asText(r[c.x]!));
      return {
        ...base,
        // Bars start at zero, always.
        scales: {
          x: { time: false, range: [-0.6, labels.length - 0.4] },
          y: { range: (_u, _min, max) => [0, max * 1.08] },
        },
        axes: [
          {
            ...AXIS,
            // Names, not a scale: no lines or ticks between them.
            grid: { show: false },
            ticks: { show: false },
            values: (_u, splits) => splits.map((i) => labels[i] ?? ""),
            space: 20,
            gap: 6,
            size: labels.some((label) => label.includes("\n")) ? 56 : 40,
          } as uPlot.Axis,
          { ...AXIS, ...this.wholeY(c), values: (_u, s) => s.map((v) => compact(v)) },
        ],
        series: [
          {},
          {
            label: columnLabel(c.columns[yi]!),
            stroke: seriesColor(0),
            fill: "#0ac8b955",
            paths: uPlot.paths.bars!({ size: [0.6, 60] }),
            points: { show: false },
            value: (_u, v) => (v == null ? "" : num(v)),
          },
        ],
        hooks: {
          ...base.hooks,
          // Every bar carries its value, so the chart reads without hovering.
          draw: [
            (u: uPlot) => {
              const ctx = u.ctx;
              const dpr = window.devicePixelRatio || 1;
              ctx.save();
              ctx.fillStyle = "#f0e6d2";
              ctx.font = `700 ${Math.round(13 * dpr)}px Rajdhani, sans-serif`;
              ctx.textAlign = "center";
              ctx.textBaseline = "bottom";
              (u.data[1] as (number | null)[]).forEach((v, i) => {
                if (v != null)
                  ctx.fillText(
                    num(v),
                    u.valToPos(i, "x", true),
                    u.valToPos(v, "y", true) - 4 * dpr,
                  );
              });
              ctx.restore();
            },
          ],
        },
      };
    }
    if (c.type === "line") {
      return {
        ...base,
        scales: { x: { time: false } },
        axes: [
          {
            ...AXIS,
            label: columnLabel(c.columns[c.x]!),
            labelFont: "600 13px Rajdhani, sans-serif",
            incrs: WHOLE,
            values: (_u, s) => s.map((v) => num(v)),
          },
          // On narrow screens the y title is a caption above the chart (a rotated title ate the plot).
          {
            ...AXIS,
            ...(c.y.length === 1 && !narrow ? { label: columnLabel(c.columns[c.y[0]!]!) } : {}),
            labelFont: "600 13px Rajdhani, sans-serif",
            ...this.wholeY(c),
            values: (_u, s) => s.map((v) => compact(v)),
            size: narrow ? 44 : 60,
          },
        ],
        series: [
          {},
          ...(this.pivot
            ? this.pivot.groups.map((g, k) => ({
                label: roleNames[g] ?? g,
                stroke: seriesColor(k),
                width: 2.5,
                points: { show: false },
                spanGaps: true,
              }))
            : c.y.map((i, k) => ({
                label: columnLabel(c.columns[i]!),
                stroke: seriesColor(k),
                width: 2.5,
                ...(k === 0 && c.y.length === 1 ? { fill: "#0ac8b922" } : {}),
                points: { show: false },
              }))),
        ],
      };
    }
    const groups =
      c.series === null
        ? [columnLabel(c.columns[yi]!)]
        : [...new Set(c.rows.map((r) => asText(r[c.series!]!)))];
    return {
      ...base,
      scales: { x: { time: false } },
      axes: [
        {
          ...AXIS,
          label: columnLabel(c.columns[c.x]!),
          labelFont: "600 13px Rajdhani, sans-serif",
          values: (_u, s) => s.map((v) => compact(v)),
        },
        {
          ...AXIS,
          label: columnLabel(c.columns[yi]!),
          labelFont: "600 13px Rajdhani, sans-serif",
          ...this.wholeY(c),
          values: (_u, s) => s.map((v) => compact(v)),
          size: 60,
        },
      ],
      // Points are drawn by the hook below, one shape per series, so series never differ by hue alone.
      series: [
        { label: columnLabel(c.columns[c.x]!) },
        ...groups.map((g, k) => ({
          label: `${SHAPES[k % SHAPES.length]!.glyph} ${roleNames[g] ?? g}`,
          stroke: seriesColor(k),
          fill: seriesColor(k),
          paths: () => null,
          points: { show: false },
        })),
      ],
      // No crosshair or snapped points: the picked point gets a ring instead (see the hook).
      cursor: {
        x: false,
        y: false,
        points: { show: false },
        drag: { x: false, y: false, setScale: false },
      },
      hooks: {
        ...base.hooks,
        draw: [
          (u: uPlot) => {
            const dpr = window.devicePixelRatio || 1;
            const r = (narrow ? 6 : 5) * dpr;
            u.ctx.save();
            u.ctx.lineWidth = 1.5 * dpr;
            u.ctx.strokeStyle = "#010a13";
            for (const row of this.order) {
              const k = c.series === null ? 0 : Math.max(0, groups.indexOf(asText(row[c.series]!)));
              u.ctx.fillStyle = seriesColor(k);
              SHAPES[k % SHAPES.length]!.draw(
                u.ctx,
                u.valToPos(asNumber(row[c.x]!), "x", true),
                u.valToPos(asNumber(row[yi]!), "y", true),
                r,
              );
            }
            u.ctx.restore();
            const row = this.pick === null ? undefined : this.order[this.pick];
            if (!row) return;
            const x = u.valToPos(asNumber(row[c.x]!), "x", true);
            const y = u.valToPos(asNumber(row[yi]!), "y", true);
            u.ctx.save();
            u.ctx.strokeStyle = "#f0e6d2";
            u.ctx.lineWidth = 2.5 * dpr;
            u.ctx.beginPath();
            u.ctx.arc(x, y, 8 * dpr, 0, Math.PI * 2);
            u.ctx.stroke();
            u.ctx.restore();
          },
        ],
      },
    };
  }

  /** @param size the pie's side in CSS pixels (default: as wide as the canvas is shown) */
  private donut(canvas: HTMLCanvasElement, c: ResolvedChart, size?: number): void {
    const yi = c.y[0]!;
    const vals = c.rows.map((r) => asNumber(r[yi]!));
    const total = vals.reduce((a, b) => a + b, 0);
    const css = size ?? (canvas.clientWidth || 260);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = css * dpr;
    canvas.height = css * dpr;
    const g = canvas.getContext("2d")!;
    g.scale(dpr, dpr);
    const cx = css / 2;
    const R = css / 2 - 8;
    let a = -Math.PI / 2;
    vals.forEach((v, i) => {
      const b = a + (v / total) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx, cx);
      g.arc(cx, cx, R, a, b);
      g.closePath();
      const color = this.sliceColor(asText(c.rows[i]![c.x]!), i);
      g.fillStyle = color;
      g.fill();
      // A thin dark seam between slices.
      g.strokeStyle = "#010a13";
      g.lineWidth = 2;
      g.stroke();
      a = b;
    });
  }

  /**
   * Saves the chart as a PNG card titled `title` (the question). It is drawn again off screen at a
   * fixed width, so the image is the same on a phone and on a desktop.
   */
  async exportPng(title: string): Promise<void> {
    const c = this.chart;
    if (!c) return;
    // At most 2x: a phone's 3x would pass the canvas size limit of some browsers (iOS ~16.7M
    // pixels) on a tall card, and the file would come out empty.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const subtitle = `${c.y.map((i) => columnLabel(c.columns[i]!)).join(", ")} por ${columnLabel(c.columns[c.x]!)}`;
    const color = (k: number): string => seriesColor(k);
    let image: HTMLCanvasElement;
    let height: number;
    let legend: LegendItem[] = [];
    let plot: uPlot | null = null;
    // uPlot draws after its constructor and the scatter hook reads the pick then: it stays
    // cleared until the card is composed, and comes back whatever happens.
    const picked = this.pick;
    let card: HTMLCanvasElement;
    try {
      if (c.type === "pie") {
        ({ image, height } = this.pieCard(c, dpr));
      } else if (c.type === "bar" && (c.y.length > 1 || c.series !== null)) {
        ({ image, height, legend } = this.groupedCard(c, dpr));
      } else {
        // The same uPlot chart, wide variant, unpicked, without a cursor, on a detached element.
        this.pick = null;
        height = 420;
        plot = new uPlot(
          { ...this.opts(c, EXPORT_INNER, false), height, cursor: { show: false } },
          this.data(c),
          document.createElement("div"),
        );
        await new Promise((done) => requestAnimationFrame(done));
        image = plot.ctx.canvas;
        if (c.type === "scatter" && c.series !== null) {
          const groups = [...new Set(c.rows.map((r) => asText(r[c.series!]!)))];
          legend = groups.map((g, k) => ({
            label: roleNames[g] ?? g,
            color: color(k),
            draw: SHAPES[k % SHAPES.length]!.draw,
          }));
        } else if (c.type === "line" && this.pivot) {
          legend = this.pivot.groups.map((g, k) => ({ label: roleNames[g] ?? g, color: color(k) }));
        } else if (c.type === "line" && c.y.length > 1) {
          legend = c.y.map((i, k) => ({ label: columnLabel(c.columns[i]!), color: color(k) }));
        }
      }
      card = compose(image, height, dpr, title, subtitle, legend, palette(this));
    } finally {
      this.pick = picked;
      plot?.destroy();
    }
    await download(card, "cblolz-grafico.png");
  }

  /** The pie and, beside it, every slice with its value and share. */
  private pieCard(c: ResolvedChart, dpr: number): { image: HTMLCanvasElement; height: number } {
    const yi = c.y[0]!;
    const total = c.rows.reduce((a, r) => a + asNumber(r[yi]!), 0);
    const size = 360;
    const height = Math.max(size, c.rows.length * 36);
    const pie = document.createElement("canvas");
    this.donut(pie, c, size);
    const image = document.createElement("canvas");
    image.width = EXPORT_INNER * dpr;
    image.height = height * dpr;
    const g = image.getContext("2d")!;
    g.scale(dpr, dpr);
    g.drawImage(pie, 0, 0, size, size);
    const colors = palette(this);
    g.textBaseline = "middle";
    c.rows.forEach((r, i) => {
      const y = 18 + i * 36;
      const v = asNumber(r[yi]!);
      g.fillStyle = this.sliceColor(asText(r[c.x]!), i);
      g.fillRect(size + 48, y - 7, 14, 14);
      g.font = `600 20px ${colors.font}`;
      g.fillStyle = colors.text;
      g.fillText(asText(r[c.x]!), size + 74, y);
      g.font = `700 20px ${colors.font}`;
      g.fillText(`${num(v)} · ${Math.round((v / total) * 100)}%`, size + 400, y);
    });
    return { image, height };
  }

  /** Bars per category and series, every value printed (as the grouped bars on screen). */
  private groupedCard(
    c: ResolvedChart,
    dpr: number,
  ): { image: HTMLCanvasElement; height: number; legend: LegendItem[] } {
    const key = c.label ?? c.x;
    const cats = [...new Set(c.rows.map((r) => asText(r[key]!)))];
    const groups =
      c.series !== null
        ? [...new Set(c.rows.map((r) => asText(r[c.series!]!)))]
        : c.y.map((i) => columnLabel(c.columns[i]!));
    const value = (cat: string, k: number): number | null => {
      const row = c.rows.find(
        (r) => asText(r[key]!) === cat && (c.series === null || asText(r[c.series]!) === groups[k]),
      );
      return row ? asNumber(row[c.series !== null ? c.y[0]! : c.y[k]!]!) : null;
    };
    const max = Math.max(1, ...cats.flatMap((cat) => groups.map((_, k) => value(cat, k) ?? 0)));
    const rowH = groups.length * 22 + 14;
    const height = cats.length * rowH;
    const image = document.createElement("canvas");
    image.width = EXPORT_INNER * dpr;
    image.height = height * dpr;
    const g = image.getContext("2d")!;
    g.scale(dpr, dpr);
    const colors = palette(this);
    const labelW = 220;
    const barW = EXPORT_INNER - labelW - 110;
    g.textBaseline = "middle";
    cats.forEach((cat, ci) => {
      const top = ci * rowH;
      g.font = `700 18px ${colors.font}`;
      g.fillStyle = colors.text;
      g.fillText(roleNames[cat] ?? cat, 0, top + rowH / 2);
      groups.forEach((_, k) => {
        const v = value(cat, k);
        const y = top + 7 + k * 22;
        g.fillStyle = seriesColor(k);
        g.fillRect(labelW, y + 2, ((v ?? 0) / max) * barW, 16);
        g.font = `700 16px ${colors.font}`;
        g.fillStyle = colors.text;
        g.fillText(v == null ? "—" : num(v), labelW + ((v ?? 0) / max) * barW + 8, y + 10);
      });
    });
    const legend = groups.map((gr, k) => ({ label: roleNames[gr] ?? gr, color: seriesColor(k) }));
    return { image, height, legend };
  }

  private teardown(): void {
    this.plot?.destroy();
    this.plot = null;
    this.ro?.disconnect();
    this.ro = null;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.teardown();
    this.sizer?.disconnect();
  }
}
customElements.define("cz-chart", CzChart);
