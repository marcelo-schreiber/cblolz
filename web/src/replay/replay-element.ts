// Spectator mode: PixiJS map in the middle, rosters on the sides, kill feed beside the map and a
// uPlot gold timeline at the bottom that doubles as the scrubber.
import { LitElement, css, html, nothing, unsafeCSS } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { DRAGON } from "../chart/colors";
import uPlot from "uplot";
import uplotCss from "uplot/dist/uPlot.min.css?inline";
import { clock, compact, dragonNames, eventLabel, num, roleNames, signedK } from "./format";
import {
  bluePlayers,
  blueTeamId,
  championImage,
  duration,
  game,
  goldDiff,
  goldDiffAt,
  itemImage,
  itemName,
  itemsAt,
  kdaAt,
  killsUntil,
  markerEvents,
  playerByNick,
  playersAt,
  redPlayers,
  sideOfTeam,
  tallyAt,
} from "./state";
import type { GameEvent, Player } from "./types";
import { PixiRift } from "./rift";

/** Gold chart height: room for a labelled scale and two marker lanes per side, and the whole
    replay still fits a 1440x900 screen. */
const GOLD_HEIGHT = 166;

/** Height of each marker strip (two lanes: objectives outside, kills next to the plot). */
const MARK_STRIP = 28;

/** One glyph and color per objective, the same in the chart, the legend and the event list. */
const MARK: Record<string, { glyph: string; color: string; name: string }> = {
  dragon: { glyph: "◆", color: "#c8aa6e", name: "dragão" },
  void_grub: { glyph: "●", color: "#9d8cff", name: "larva" },
  rift_herald: { glyph: "⬢", color: "#4fe0d0", name: "arauto" },
  baron: { glyph: "■", color: "#b48cff", name: "barão" },
  atakhan: { glyph: "★", color: "#ff8a3d", name: "atakhan" },
  tower: { glyph: "▲", color: "#c8aa6e", name: "torre" },
  inhibitor: { glyph: "✦", color: "#f0e6d2", name: "inibidor" },
  kill: { glyph: "✕", color: "#f0e6d2", name: "abate" },
};

function markColor(e: GameEvent): string {
  if (e.event_type === "dragon") return DRAGON[e.subtype ?? ""] ?? MARK.dragon!.color;
  if (e.event_type === "kill") return e.team_id === blueTeamId ? "#3aa0ff" : "#ff4655";
  return MARK[e.event_type]?.color ?? "#c8aa6e";
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A gold-axis step that gives two or three labelled lines per side (500, 1k, 2k, 5k, 10k...). */
function goldStep(max: number): number {
  const steps = [500, 1000, 2000, 2500, 5000, 10000, 20000];
  return steps.find((s) => max / s <= 3) ?? 20000;
}

/** Rough area of Summoner's Rift for a Riot position (0..~15k, origin at the blue base). */
function zoneOf(x: number, y: number): string {
  const sum = x + y;
  if (sum < 5200) return "base azul";
  if (sum > 24600) return "base vermelha";
  if (x < 2600 || y > 12400) return "rota superior";
  if (y < 2600 || x > 12400) return "rota inferior";
  if (Math.abs(x - y) < 1600) return "rota do meio";
  if (Math.abs(sum - 14900) < 1700) return "rio";
  return sum < 14900 ? "selva azul" : "selva vermelha";
}

/** The broadcast at game time t: the VOD's game-start offset plus t (approximate: pauses shift it). */
function vodAt(url: string, t: number): string {
  try {
    const u = new URL(url);
    const start = Number(u.searchParams.get("t") ?? 0);
    u.searchParams.set("t", String(Math.max(0, Math.floor(start + t))));
    return u.toString();
  } catch {
    return url;
  }
}

/** Skip-to-event icons in SVG: a bare ▶ next to "Assistir" read as a second play button. */
function skipIcon(dir: 1 | -1) {
  return html`<svg
    class="skip-ic"
    viewBox="0 0 16 16"
    width="14"
    height="14"
    aria-hidden="true"
    focusable="false"
  >
    <path
      fill="currentColor"
      d=${dir > 0 ? "M2 2l8 6-8 6zM11 2h3v12h-3z" : "M14 2L6 8l8 6zM2 2h3v12H2z"}
    />
  </svg>`;
}

/** The gold lead every five minutes, in words (the chart's text alternative). */
function goldSummary(): string {
  const parts: string[] = [];
  for (let m = 5; m * 60 <= duration; m += 5) {
    const d = goldDiffAt(m * 60);
    parts.push(
      `${m} min: ${d === 0 ? "igual" : `${d > 0 ? game.blue_team : game.red_team} ${signedK(Math.abs(d))}`}`,
    );
  }
  const end = goldDiffAt(duration);
  parts.push(
    `final: ${end > 0 ? game.blue_team : game.red_team} ${signedK(Math.abs(end))}, vitória da ${game.winner}`,
  );
  return `Vantagem de ouro: ${parts.join("; ")}.`;
}

/** Where everyone is at time t, in words: the map's text alternative. */
function whereText(t: number): string {
  const byTeam = (side: "blue" | "red") =>
    playersAt(t)
      .filter((p) => p.player.side === side)
      .map((p) => `${p.player.nickname} ${p.dead ? "morto" : zoneOf(p.x, p.y)}`)
      .join(", ");
  return `${game.blue_team}: ${byTeam("blue")}. ${game.red_team}: ${byTeam("red")}.`;
}

/** The same areas in the short words casters use, for the compact roster cards. */
const ZONE_SHORT: Record<string, string> = {
  "base azul": "base",
  "base vermelha": "base",
  "rota superior": "top",
  "rota inferior": "bot",
  "rota do meio": "mid",
  rio: "rio",
  "selva azul": "selva",
  "selva vermelha": "selva",
};

/** One event in words, for the readout and the event list. */
function describe(e: GameEvent): string {
  const team = e.team_id === blueTeamId ? game.blue_team : game.red_team;
  if (e.event_type === "kill")
    return `${team}: ${e.killer ?? "execução"} abateu ${e.victim ?? ""}`.trim();
  return `${team}: ${eventLabel(e.event_type, e.subtype, e.lane)}`;
}

export class CzReplay extends LitElement {
  static override properties = {
    t: { type: Number },
    label: { type: String },
    playing: { state: true },
    speed: { state: true },
    nearEvent: { state: true },
    spoken: { state: true },
    tip: { state: true },
    wide: { state: true },
  };
  /** The game's name, from the answer (the server's words, never the LLM's). */
  declare label: string;
  /** The event in focus (hovered marker, or the one a jump, the feed or the list went to). */
  declare nearEvent: GameEvent | null;
  /** Polite announcement for explicit jumps only (never during playback or dragging). */
  declare spoken: string;
  /** The champion under the pointer on the map, in words. */
  declare tip: string;
  /** Three-column layout (>= 1280 px): the DOM order follows it, so focus follows the screen. */
  declare wide: boolean;
  private readonly wideQuery = window.matchMedia("(min-width: 1280px)");
  private onWide = () => {
    this.wide = this.wideQuery.matches;
    void this.updateComplete.then(this.fitMap);
  };
  declare t: number;
  declare playing: boolean;
  declare speed: number;
  private rift: PixiRift | null = null;
  private gold: uPlot | null = null;
  private raf = 0;
  private last = 0;
  private ro: ResizeObserver | null = null;
  private sizer: ResizeObserver | null = null;

  static override styles = [
    unsafeCSS(uplotCss),
    css`
      /* One column by default, in reading order: score, map, controls, gold chart, feed, rosters.
         From 1280 px the same elements are placed in named areas, so the DOM (and focus) order
         never fights what is on screen. */
      :host {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 12px;
      }
      @media (min-width: 1280px) {
        :host {
          /* The map column is exactly the map (--map-size, set by fitMap); leftover width is spread
             evenly between the four columns, so the gaps match on both sides. */
          grid-template-columns: 250px var(--map-size, minmax(0, 1fr)) 250px 250px;
          justify-content: space-between;
          grid-template-areas:
            "hud hud hud hud"
            "blue map feed red"
            "tr tr tr tr"
            "tl tl tl tl";
          column-gap: 20px;
          row-gap: 12px;
        }
        :host .map {
          width: var(--map-size, 100%);
          max-width: none;
        }
        .hud-top {
          grid-area: hud;
        }
        .map-cell {
          grid-area: map;
        }
        /* Beside the map the kill list stretches to its row but never sizes it (contain: size):
           new kills would otherwise grow the row and push the chart down. The newest are on
           top; older ones scroll inside it. */
        .feed-col {
          grid-area: feed;
          contain: size;
          overflow-y: auto;
        }
        .roster.blue {
          grid-area: blue;
        }
        .roster.red {
          grid-area: red;
        }
        .transport {
          grid-area: tr;
        }
        .timeline {
          grid-area: tl;
        }
      }
      /* Tall desktops: the replay fills the screen below the top bar, all of it visible at once. */
      @media (min-width: 1280px) and (min-height: 860px) {
        :host {
          grid-template-rows: auto minmax(0, 1fr) auto auto;
          height: calc(100dvh - 92px);
          row-gap: 10px;
        }
        :host .map-cell {
          min-height: 0;
        }
        /* Compact cards so all five players fit. */
        :host .roster {
          min-height: 0;
          overflow: auto;
          gap: 4px;
        }
        :host .card {
          grid-template-columns: 38px 1fr;
          padding: 4px 6px;
          gap: 2px 8px;
        }
        :host .face img {
          width: 38px;
          height: 38px;
        }
        :host .its img {
          min-height: 0;
          height: 18px;
        }
        :host .its {
          min-height: 0;
        }
        :host .its img {
          width: 18px;
        }
        :host .nm {
          font-size: 15px;
        }
        :host .transport {
          margin-bottom: -10px;
          border-bottom: 0;
        }
      }
      .sr {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      /* Under 1280 px the controls are fixed above the bottom nav (phones) or the screen's edge,
         with the clock and the lead, and the page keeps room for them at the end. */
      @media (max-width: 1279px) {
        :host {
          padding-bottom: 120px;
        }
        :host .transport {
          position: fixed;
          left: 100px;
          right: 0;
          bottom: 0;
          z-index: 8;
          box-shadow: 0 -8px 16px #010a13;
        }
        :host .now {
          display: block;
        }
        :host .bar {
          flex-wrap: wrap;
        }
        :host input[type="range"] {
          order: 1;
          flex-basis: 100%;
          height: 28px;
        }
      }
      @media (max-width: 760px) {
        :host .transport {
          bottom: 64px;
          left: 0;
        }
        /* One row of buttons on phones: the arrows keep their names for screen readers. */
        :host .word {
          display: none;
        }
        :host .bar {
          gap: 8px;
        }
        :host .play {
          flex: 1;
          min-width: 0;
        }
      }
      /* Short viewports (400% zoom, landscape phones): fixed bars would leave no room, so the
         controls scroll with the page there. */
      @media (max-height: 500px) {
        :host .transport {
          position: static;
          box-shadow: none;
        }
        :host {
          padding-bottom: 0;
        }
        :host .map {
          width: max(200px, min(100%, 420px, 100dvh - 40px));
        }
      }
      /* Tablets: map and kill feed side by side, the gold chart, then both rosters side by side. */
      @media (min-width: 761px) and (max-width: 1279px) {
        :host {
          grid-template-columns: minmax(0, 1fr) 260px;
          grid-template-areas:
            "hud hud"
            "map feed"
            "tl tl"
            "blue red";
          column-gap: 16px;
        }
        .hud-top {
          grid-area: hud;
        }
        .map-cell {
          grid-area: map;
        }
        /* Beside the map the kill list stretches to its row but never sizes it (contain: size):
           new kills would otherwise grow the row and push the chart down. The newest are on
           top; older ones scroll inside it. */
        .feed-col {
          grid-area: feed;
          contain: size;
          overflow-y: auto;
        }
        .timeline {
          grid-area: tl;
        }
        .roster.blue {
          grid-area: blue;
        }
        .roster.red {
          grid-area: red;
        }
        :host .roster {
          grid-template-columns: minmax(0, 1fr);
        }
      }
      .transport {
        background: var(--color-panel);
        border: 1px solid var(--color-gold-4);
        padding: 8px 10px;
      }
      .now {
        display: none;
        margin: 0 0 6px;
        font: 600 14px/1.2 var(--font-ui);
        color: var(--color-ink-2);
      }
      .now b {
        color: var(--color-hex);
      }
      .now .last {
        color: var(--color-gold-1);
      }
      .now {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .game-line {
        display: none;
        margin: 0;
        font: 700 15px/1.2 var(--font-ui);
        color: var(--color-gold-2);
      }
      @media (max-width: 760px) {
        .game-line {
          display: block;
        }
      }
      .winner {
        margin: 0;
        padding: 6px 14px;
        font: 700 18px/1.2 var(--font-display);
        color: var(--color-void);
        background: var(--color-gold-2);
      }
      /* The way to the real broadcast: filled in the action color, the one solid control. */
      .vod {
        font: 700 14px/1 var(--font-ui);
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--color-void);
        background: var(--color-hex);
        text-decoration: none;
        border: 1px solid var(--color-hex);
        padding: 9px 16px;
        white-space: nowrap;
      }
      .vod:hover {
        background: var(--color-ink);
        border-color: var(--color-ink);
      }
      .skip-ic {
        vertical-align: -2px;
      }
      .map:focus {
        outline: none;
      }
      .mini {
        display: none;
        grid-column: 1 / -1;
        margin: 0;
        padding: 6px 10px;
        font: 600 13px/1.3 var(--font-ui);
        color: var(--color-ink-2);
        border-top: 1px solid var(--color-gold-5);
        justify-content: space-between;
        gap: 8px;
      }
      @media (max-width: 1279px) {
        .mini {
          display: flex;
        }
      }
      @media (max-width: 480px) {
        .mini .xtra {
          display: none;
        }
      }
      .mini .b {
        color: var(--color-blue);
      }
      .mini .r {
        color: var(--color-red);
        text-align: right;
      }
      /* Score bar in team colors: each half is tinted and underlined with its side's color. */
      .hud-top {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
        align-items: stretch;
        border: 1px solid var(--color-gold-4);
        border-bottom-color: var(--color-gold-3);
        background: #010a13;
      }
      .team {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 10px 18px;
        font: 700 22px/1 var(--font-display);
        letter-spacing: 0.04em;
        color: var(--color-gold-1);
      }
      .team.blue {
        justify-content: flex-end;
        background: #3aa0ff26;
        box-shadow: inset 0 -3px 0 var(--color-blue);
      }
      .team.red {
        background: #ff465526;
        box-shadow: inset 0 -3px 0 var(--color-red);
      }
      .team .name {
        padding: 4px 10px;
        color: #fff;
      }
      .team.blue .name {
        background: var(--color-blue);
        color: var(--color-void);
      }
      .team.red .name {
        background: var(--color-red);
        color: var(--color-void);
      }
      .stat {
        font: 600 14px/1.3 var(--font-ui);
        text-align: inherit;
        color: var(--color-ink-2);
        white-space: nowrap;
      }
      .drakes {
        display: inline-flex;
        gap: 3px;
      }
      /* Dragons as initials on their color (N for Nuvem...), never color alone. */
      .drk {
        display: inline-grid;
        place-items: center;
        width: 16px;
        height: 16px;
        font: 700 13px/1 var(--font-ui);
        color: var(--color-void);
      }
      ${unsafeCSS(
        Object.entries(DRAGON)
          .map(([k, c]) => `.d-${k}{background:${c}}`)
          .join(""),
      )}
      .center {
        text-align: center;
        padding: 8px 22px;
        background: var(--color-panel);
        border-inline: 1px solid var(--color-gold-4);
      }
      .kills {
        font: 700 34px/1 var(--font-ui);
        color: var(--color-gold-1);
        letter-spacing: 0.06em;
      }
      .kills .b {
        color: var(--color-blue);
      }
      .kills .r {
        color: var(--color-red);
      }
      .clock {
        font: 700 18px/1 var(--font-ui);
        color: var(--color-hex);
      }
      .lead {
        font: 600 13px/1.4 var(--font-ui);
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: var(--color-ink-2);
      }
      @media (max-width: 1279px) {
        .roster {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
        }
        .hud-top .stat {
          display: none;
        }
        .team {
          font-size: 16px;
          padding: 8px;
          gap: 8px;
        }
        .center {
          padding: 6px 10px;
        }
        .kills {
          font-size: 26px;
        }
      }
      /* Phones: names only in the score bar; dragons stay in the rosters' place below. */
      @media (max-width: 480px) {
        .team .drakes {
          display: none;
        }
        .team .name {
          padding: 3px 6px;
        }
      }
      .roster {
        display: grid;
        gap: 6px;
        align-content: start;
      }
      .card {
        display: grid;
        grid-template-columns: 48px 1fr;
        gap: 4px 10px;
        padding: 6px 8px;
        background: var(--color-panel);
        border: 1px solid var(--color-edge);
        border-left: 3px solid var(--color-blue);
      }
      .roster.red .card {
        border-left-color: var(--color-red);
      }
      /* Dead: only the portrait fades, and a visible tag says so (the text keeps its contrast). */
      .card.dead .face img {
        opacity: 0.4;
        filter: grayscale(1);
      }
      .dead-tag {
        font: 700 13px/1 var(--font-ui);
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--color-void);
        background: var(--color-ink-2);
        padding: 2px 4px;
        margin-left: 4px;
        vertical-align: 2px;
      }
      /* Only as tall as the portrait: a card whose items wrap to two lines grows, and the level
         badge must stay on the portrait's corner, not at the bottom of the card. */
      .face {
        position: relative;
        grid-row: span 2;
        align-self: start;
      }
      .face img {
        width: 48px;
        height: 48px;
        display: block;
        border: 1px solid var(--color-gold-4);
      }
      .lvl {
        position: absolute;
        bottom: -4px;
        right: -4px;
        background: var(--color-void);
        border: 1px solid var(--color-gold-3);
        color: var(--color-gold-1);
        font: 700 13px/1 var(--font-ui);
        padding: 2px 3px;
      }
      .nm {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font: 700 16px/1.1 var(--font-ui);
      }
      .nm small {
        color: var(--color-ink-3);
        font-weight: 600;
      }
      .kda {
        color: var(--color-gold-1);
        font-variant-numeric: tabular-nums;
      }
      /* Six items and the area/CS line can't share 250 px: the line wraps under the items. */
      .its {
        display: flex;
        flex-wrap: wrap;
        gap: 2px;
        align-items: center;
        min-height: 22px;
      }
      .its img {
        width: 22px;
        height: 22px;
        border: 1px solid var(--color-gold-5);
      }
      .its .cs {
        margin-left: auto;
        white-space: nowrap;
        font: 600 13px var(--font-ui);
        color: var(--color-ink-3);
      }
      .map-cell {
        display: grid;
        justify-items: center;
        align-content: start;
        gap: 6px;
      }
      /* Below 1280 px the map also fits the height left between the bars, so the whole map is
         visible during playback (tablets, landscape phones). */
      .map {
        /* --free is measured in JS (viewport minus the bars above and below the map). */
        width: max(200px, min(100%, 620px, var(--free, calc(100dvh - 350px))));
        aspect-ratio: 1;
        border: 1px solid var(--color-gold-4);
        background: #000;
        box-sizing: border-box;
        cursor: crosshair;
      }
      .map canvas {
        display: block;
      }
      .map-tip {
        margin: 0;
        min-height: 1.4em;
        font: 600 14px/1.4 var(--font-ui);
        color: var(--color-ink-2);
        text-align: center;
      }
      .zone {
        color: var(--color-ink-2);
      }
      .feed {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 4px;
        align-content: start;
        width: 100%;
        min-height: 0;
        overflow: hidden;
      }
      .feed-col {
        display: flex;
        flex-direction: column;
        width: 100%;
        min-height: 0;
        overflow: hidden;
      }
      .feed-title {
        font: 700 16px/1.2 var(--font-ui);
        color: var(--color-gold-2);
        margin: 0 0 6px;
      }
      .feed .none {
        color: var(--color-ink-3);
        font: 600 13px var(--font-ui);
        background: none;
        border: 0;
      }
      .feed li {
        display: flex;
      }
      .feed li > button {
        flex: 1;
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px 6px;
        padding: 5px 8px;
        min-height: 32px;
        text-align: left;
        text-transform: none;
        letter-spacing: 0;
        font: 600 13px/1.1 var(--font-ui);
        color: var(--color-ink);
        background: #010a13dd;
        border: 1px solid var(--color-edge);
        border-right: 3px solid var(--color-blue);
        animation: in 0.3s ease-out;
      }
      .feed li.red > button {
        border-right-color: var(--color-red);
      }
      .feed li > button:hover {
        border-color: var(--color-gold-3);
        box-shadow: none;
      }
      .feed .tag {
        font-size: 13px;
        font-weight: 700;
        padding: 1px 4px;
        color: var(--color-void);
        background: var(--color-blue);
      }
      .feed li.red .tag {
        background: var(--color-red);
      }
      .feed img {
        width: 22px;
        height: 22px;
      }
      .feed .x {
        color: var(--color-gold-2);
      }
      .feed .when {
        color: var(--color-ink-3);
        font-variant-numeric: tabular-nums;
      }
      @media (max-width: 760px) {
        .feed li:nth-child(n + 5) {
          display: none;
        }
      }
      @keyframes in {
        from {
          transform: translateX(20px);
          opacity: 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .feed li,
        .feed li > button {
          animation: none;
        }
      }
      .timeline {
        background: var(--color-panel);
        border: 1px solid var(--color-gold-4);
        padding: 8px 10px 4px;
      }
      .bar {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      button {
        font: 700 14px/1 var(--font-ui);
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: var(--color-gold-1);
        background: #141b22;
        border: 1px solid var(--color-gold-3);
        padding: 8px 14px;
        cursor: pointer;
      }
      button:hover {
      }
      button[aria-pressed="true"] {
        border-color: var(--color-hex);
        color: var(--color-hex);
      }
      /* Both labels share one cell, the hidden one invisible: the button is always as wide as
         the longer one, so switching never moves the bar. */
      .play {
        display: inline-grid;
        white-space: nowrap;
        border-color: var(--color-hex);
      }
      .play-l {
        grid-area: 1 / 1;
        justify-self: center;
      }
      .play-l[hidden] {
        display: inline;
        visibility: hidden;
      }
      input[type="range"] {
        flex: 1;
        min-width: 0;
        accent-color: var(--color-hex);
      }

      .gold:focus-visible {
        outline: 2px solid var(--color-hex);
        outline-offset: 2px;
      }
      .gold {
        width: 100%;
        cursor: ew-resize;
        user-select: none;
        touch-action: pan-y;
      }
      /* Keyboard tips only where there is a pointer that hovers (not on touch screens). */
      @media (hover: none) {
        .kbd-hint {
          display: none;
        }
      }
      @media (max-width: 760px) {
        :host .bar button {
          padding: 6px 10px;
        }
        .feed .tag {
          font-size: 13px;
        }
      }
      /* The event readout has its own slot on one line, empty or not, so naming an event never
         pushes the chart down. */
      .tl-head {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        align-items: baseline;
        gap: 2px 16px;
      }
      @media (max-width: 760px) {
        .tl-head {
          grid-template-columns: minmax(0, 1fr);
        }
        .ev-readout {
          text-align: start;
        }
      }
      .tl-t {
        margin: 0 0 2px;
        font: 700 16px/1.3 var(--font-ui);
        color: var(--color-gold-2);
      }
      .tl-hint {
        letter-spacing: 0.04em;
        text-transform: none;
        color: var(--color-ink-2);
        font-weight: 600;
      }
      .keys {
        margin: 6px 0 0;
        font: 600 13px/1.3 var(--font-ui);
        color: var(--color-ink-2);
      }
      @media (max-width: 1279px) {
        .keys {
          display: none;
        }
      }
      .ev-readout {
        margin: 2px 0;
        min-height: 1.4em;
        text-align: end;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        font: 600 14px/1.4 var(--font-ui);
        color: var(--color-gold-1);
      }
      .legend {
        display: flex;
        flex-wrap: wrap;
        gap: 2px 12px;
        font: 600 13px/1.4 var(--font-ui);
        color: var(--color-ink-2);
        margin: 2px 0;
        padding: 0;
        list-style: none;
      }
      .legend .lb {
        color: var(--color-blue);
      }
      .legend .lr {
        color: var(--color-red);
      }
      .legend .g {
        margin-right: 3px;
      }
      ${unsafeCSS(
        Object.entries(MARK)
          .map(([k, m]) => `.m-${k}{color:${m.color}}`)
          .join(""),
      )}
      /* Legend and the event list share one row, so the map gets the height. */
      .tl-foot {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 2px 18px;
      }
      details.events {
        margin-top: 0;
      }
      details.events[open] {
        flex-basis: 100%;
      }
      details.events summary {
        cursor: pointer;
        font: 700 15px var(--font-ui);
        color: var(--color-gold-2);
        padding: 4px 0;
      }
      .ev-list {
        list-style: none;
        margin: 4px 0 0;
        padding: 0;
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
        gap: 3px;
        max-height: 220px;
        overflow: auto;
      }
      .ev-list button {
        width: 100%;
        text-align: left;
        text-transform: none;
        letter-spacing: 0;
        font: 600 13px var(--font-ui);
        color: var(--color-ink);
        padding: 5px 8px;
        background: #010a13;
        border: 1px solid var(--color-edge);
      }
      .ev-list button[aria-current="true"] {
        border-color: var(--color-hex);
      }
      .ev-list .when {
        color: var(--color-ink-2);
        margin-right: 6px;
        font-variant-numeric: tabular-nums;
      }
      :focus-visible {
        outline: 2px solid var(--color-hex);
        outline-offset: 2px;
      }
    `,
  ];

  constructor() {
    super();
    this.t = 0;
    this.label = "";
    this.playing = false;
    this.speed = 30;
    this.nearEvent = null;
    this.spoken = "";
    this.tip = "";
    this.wide = this.wideQuery.matches;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.wideQuery.addEventListener("change", this.onWide);
  }

  /** A link may name a minute past the end: the replay stops at the last second. */
  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("t") && (this.t > duration || this.t < 0))
      this.t = Math.max(0, Math.min(duration, this.t));
  }

  /** Moves the time; an event passed along becomes the one shown (and, if asked, announced). */
  private seek(time: number, ev: GameEvent | null = null, speak = false): void {
    this.t = Math.max(0, Math.min(duration, time));
    this.nearEvent = ev;
    if (speak && ev) this.spoken = `${clock(ev.t)}, ${describe(ev)}`;
  }

  /** From the feed or the event list: on stacked layouts the map is far up, so bring it into view. */
  private seekAndShow(ev: GameEvent): void {
    this.seek(ev.t, ev, true);
    if (window.matchMedia("(max-width: 1279px)").matches) {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const map = this.renderRoot.querySelector<HTMLElement>(".map");
      map?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
      // Focus follows the view, so the next Tab starts from the map, not far below it.
      map?.focus({ preventScroll: true });
    }
  }

  /** Previous or next marker event from the current time. */
  private jump(dir: 1 | -1): void {
    const list =
      dir > 0
        ? markerEvents.find((e) => e.t > this.t + 0.5)
        : [...markerEvents].reverse().find((e) => e.t < this.t - 0.5);
    if (list) this.seek(list.t, list, true);
  }

  /** The gold chart by keyboard: arrows go to the previous or next event (announced). */
  private onGoldKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === " ") this.toggle();
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") this.jump(1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") this.jump(-1);
    else if (e.key === "Home") this.seek(0);
    else if (e.key === "End") this.seek(duration);
    else return;
    e.preventDefault();
  };

  /** The slider moves by minutes: arrows 1 min, Page Up/Down 5 min; Space plays, as the hint says. */
  private onSlideKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return; // browser shortcuts (Alt+← is Back)
    if (e.key === " ") {
      e.preventDefault();
      this.toggle();
      return;
    }
    const step = {
      ArrowRight: 60,
      ArrowUp: 60,
      ArrowLeft: -60,
      ArrowDown: -60,
      PageUp: 300,
      PageDown: -300,
    }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      this.seek(this.t + step);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      this.seek(e.key === "Home" ? 0 : duration);
    }
  };

  private card(
    p: Player,
    k: { k: number; d: number; a: number },
    at: { level: number; cs: number; dead: boolean; x: number; y: number },
  ) {
    return html`<article class="card ${at.dead ? "dead" : ""}">
      <span class="face"
        ><img src=${championImage(p.ddragon_key) ?? ""} alt=${p.champion} /><span class="lvl"
          ><span class="sr">nível </span>${at.level}</span
        ></span
      >
      <span class="nm"
        ><span
          >${p.nickname}
          <small>${roleNames[p.role] ?? p.role}</small
          >${at.dead ? html`<span class="dead-tag">morto</span>` : nothing}</span
        ><span class="kda"
          ><span aria-hidden="true">${k.k}/${k.d}/${k.a}</span
          ><span class="sr"
            >${plural(k.k, "abate", "abates")}, ${plural(k.d, "morte", "mortes")},
            ${plural(k.a, "assistência", "assistências")}</span
          ></span
        ></span
      >
      <span class="its"
        >${itemsAt(p, this.t).map((id) => html`<img src=${itemImage(id) ?? ""} alt=${itemName(id)} title=${itemName(id)} />`)}<span
          class="cs"
          >${at.dead ? "" : html`<span class="zone" title=${zoneOf(at.x, at.y)}><span aria-hidden="true">${ZONE_SHORT[zoneOf(at.x, at.y)]}</span><span class="sr">${zoneOf(at.x, at.y)}</span></span> · `}${at.cs}
          CS</span
        ></span
      >
    </article>`;
  }

  override render() {
    const t = this.t;
    const tally = tallyAt(t);
    const kda = kdaAt(t);
    const at = new Map(playersAt(t).map((x) => [x.player.nickname, x]));
    const diff = goldDiffAt(t);
    const feed = killsUntil(t)
      .slice(this.wide ? -12 : -8)
      .reverse();
    const drakes = (l: string[]) =>
      html`<span class="drakes"
        >${l.map((d) => html`<span class="drk d-${d}" title=${dragonNames[d] ?? d}><span aria-hidden="true">${(dragonNames[d] ?? d).charAt(0)}</span></span>`)}<span
          class="sr"
          >${l.length ? `, dragões: ${l.map((d) => dragonNames[d] ?? d).join(", ")}` : ""}</span
        ></span
      >`;
    const nowEvent = this.nearEvent;
    const feedRow = (e: GameEvent) => {
      const k = e.killer ? playerByNick.get(e.killer) : undefined;
      const v = e.victim ? playerByNick.get(e.victim) : undefined;
      const team = e.team_id === blueTeamId ? game.blue_team : game.red_team;
      return html`<li class=${sideOfTeam(e.team_id)}>
        <button @click=${() => this.seekAndShow(e)}>
          <span class="when">${clock(e.t)}</span><span class="tag">${team}</span>
          ${k ? html`<img src=${championImage(k.ddragon_key) ?? ""} alt="" />` : ""}${e.killer ?? "execução"}
          <span class="x" aria-hidden="true">⚔</span><span class="sr">abateu</span>
          ${v ? html`<img src=${championImage(v.ddragon_key) ?? ""} alt="" />` : ""}${e.victim ?? ""}
        </button>
      </li>`;
    };
    const roster = (side: "blue" | "red", team: string, list: Player[]) =>
      html`<section class="roster ${side}" aria-labelledby="t-${side}">
        <h2 class="sr" id="t-${side}">${team}</h2>
        ${list.map((p) => this.card(p, kda.get(p.nickname)!, at.get(p.nickname)!))}
      </section>`;
    // Not a live region: jumps are announced once by the transport's own region instead.
    // The latest kill or objective, shown in the fixed controls on stacked layouts.
    const lastEvent = [...markerEvents].reverse().find((e) => e.t <= t) ?? null;
    const feedCol = html`<div class="feed-col">
      <h2 class="feed-title" id="feed-title">
        Abates <span class="sr">até ${clock(t)}; escolha um para ir ao momento</span>
      </h2>
      <ol class="feed" aria-labelledby="feed-title">
        ${feed.length === 0 ? html`<li class="none">Nenhum abate ainda.</li>` : nothing}
        ${repeat(feed, (e) => `${e.t}-${e.killer}-${e.victim}`, feedRow)}
      </ol>
    </div>`;
    // Narrow phones keep the line short (gold, towers, dragons); the rest is in the extra span.
    const miniSide = (
      name: string,
      x: { gold: number; towers: number; dragons: string[]; barons: number; grubs: number },
    ) =>
      html`${name}: ${compact(x.gold)} ouro, ${plural(x.towers, "torre", "torres")},
        ${plural(x.dragons.length, "dragão", "dragões")}<span class="xtra"
          >${x.dragons.length ? ` (${x.dragons.map((d) => dragonNames[d] ?? d).join(", ")})` : ""},
          ${plural(x.barons, "barão", "barões")}, ${plural(x.grubs, "larva", "larvas")}</span
        >`;
    const objectives = (x: { barons: number; grubs: number }) =>
      `${plural(x.barons, "barão", "barões")} · ${plural(x.grubs, "larva", "larvas")}`;
    return html`
      <p class="game-line">${this.label}</p>
      <div class="hud-top" role="group" aria-label="Placar">
        <div class="team blue">
          <span class="stat"
            >${num(tally.blue.gold)} ouro · ${plural(tally.blue.towers, "torre", "torres")}<br />${objectives(tally.blue)}</span
          >${drakes(tally.blue.dragons)}<span class="name">${game.blue_team}</span>
        </div>
        <div class="center">
          <div class="kills">
            <span class="b">${tally.blue.kills}</span> <span aria-hidden="true">⚔</span
            ><span class="sr">a</span> <span class="r">${tally.red.kills}</span
            ><span class="sr"> em abates</span>
          </div>
          <div class="clock">${clock(t)}</div>
          <div class="lead">
            ${diff === 0 ? "ouro igual" : `${diff > 0 ? game.blue_team : game.red_team} ${signedK(Math.abs(diff))}`}
          </div>
        </div>
        <div class="team red">
          <span class="name">${game.red_team}</span>${drakes(tally.red.dragons)}<span class="stat"
            >${plural(tally.red.towers, "torre", "torres")} · ${num(tally.red.gold)} ouro<br />${objectives(tally.red)}</span
          >
        </div>
        <p class="mini">
          <span class="b">${miniSide(game.blue_team, tally.blue)}</span
          ><span class="r">${miniSide(game.red_team, tally.red)}</span>
        </p>
      </div>
      ${this.wide ? html`${roster("blue", game.blue_team, bluePlayers)}` : nothing}
      <div class="map-cell">
        ${t >= duration ? html`<p class="winner">${game.winner} venceu</p>` : nothing}
        <div
          class="map"
          tabindex="-1"
          role="img"
          aria-label="Mapa aos ${clock(t)}"
          aria-describedby="where"
          @pointermove=${this.onMapPointer}
          @pointerdown=${this.onMapPointer}
          @pointerleave=${() => (this.tip = "")}
        ></div>
        <p class="sr" id="where">${whereText(t)}</p>
        <p class="map-tip" aria-hidden="true">${this.tip}</p>
      </div>
      <div class="transport" role="group" aria-label="Controles do replay">
        <p class="now" aria-hidden="true">
          <b>${clock(t)}</b> ·
          ${diff === 0 ? "ouro igual" : `${diff > 0 ? game.blue_team : game.red_team} ${signedK(Math.abs(diff))}`}${
            lastEvent
              ? html`<span class="last"> · ${clock(lastEvent.t)} ${describe(lastEvent)}</span>`
              : nothing
          }
        </p>
        <div class="bar">
          <button class="play" @click=${this.toggle}>
            <span class="play-l" ?hidden=${this.playing}
              ><span aria-hidden="true">▶</span> Assistir</span
            ><span class="play-l" ?hidden=${!this.playing}
              ><span aria-hidden="true">❚❚</span> Pausar</span
            >
          </button>
          <button class="step" @click=${() => this.jump(-1)} aria-label="Evento anterior">
            ${skipIcon(-1)}<span class="word"> Evento</span>
          </button>
          <button class="step" @click=${() => this.jump(1)} aria-label="Próximo evento">
            <span class="word">Evento </span>${skipIcon(1)}
          </button>
          <input
            type="range"
            min="0"
            max=${duration}
            step="1"
            .value=${String(Math.round(t))}
            aria-label="Tempo da partida"
            aria-valuetext="${clock(t)} de ${clock(duration)}; ${diff === 0 ? "ouro igual" : `${diff > 0 ? game.blue_team : game.red_team} na frente por ${num(Math.round(Math.abs(diff)))} de ouro`}"
            @input=${this.onSlide}
            @keydown=${this.onSlideKey}
          />
          <button
            class="speed"
            title="Velocidade: ${this.speed}× o tempo real (toque para mudar)"
            @click=${this.cycleSpeed}
          >
            <span class="word">Velocidade </span>${this.speed}×
          </button>
          ${
            game.vod_game_start
              ? html`<a
                  class="vod"
                  href=${vodAt(game.vod_game_start, t)}
                  target="_blank"
                  rel="noopener"
                  title="Abre a transmissão neste momento; pausas no jogo podem deslocar alguns segundos"
                  >YouTube <span aria-hidden="true">↗</span
                  ><span class="sr"> neste momento (abre em nova aba)</span></a
                >`
              : game.vod_url
                ? html`<a
                    class="vod"
                    href=${game.vod_url}
                    target="_blank"
                    rel="noopener"
                    title="Abre o vídeo do jogo"
                    >YouTube <span aria-hidden="true">↗</span
                    ><span class="sr"> (vídeo do jogo, abre em nova aba)</span></a
                  >`
                : nothing
          }
        </div>
        <p class="sr" aria-live="polite">${this.spoken}</p>
      </div>
      <section class="timeline" aria-labelledby="tl-t">
        <div class="tl-head">
          <h2 class="tl-t" id="tl-t">
            Vantagem de ouro
            <span class="tl-hint">(acima ${game.blue_team}, abaixo ${game.red_team})</span>
          </h2>
          <p class="ev-readout">
            ${nowEvent ? `${clock(nowEvent.t)} · ${describe(nowEvent)}` : ""}
          </p>
        </div>
        <div
          class="gold"
          tabindex="0"
          role="group"
          aria-roledescription="gráfico"
          aria-label="Vantagem de ouro por minuto"
          aria-describedby="gold-help gold-sum"
          @keydown=${this.onGoldKey}
        ></div>
        <p class="sr" id="gold-help">
          Espaço assiste ou pausa; setas vão ao evento anterior ou seguinte; Home e End, ao início e
          ao fim.
        </p>
        <p class="sr" id="gold-sum">${goldSummary()}</p>
        <div class="tl-foot">
          <ul class="legend" aria-label="Legenda">
            ${Object.entries(MARK).map(([k, m]) => html`<li><span class="g m-${k}" aria-hidden="true">${m.glyph}</span>${m.name}</li>`)}
          </ul>
          <details class="events">
            <summary>Lista de eventos (${markerEvents.length})</summary>
            <ol class="ev-list">
              ${markerEvents.map(
                (e) =>
                  html`<li>
                    <button
                      aria-current=${String(Math.abs(e.t - t) < 1)}
                      @click=${() => this.seekAndShow(e)}
                    >
                      <span class="when">${clock(e.t)}</span
                      ><span class="g m-${e.event_type}" aria-hidden="true"
                        >${MARK[e.event_type]?.glyph ?? "•"}</span
                      >
                      ${describe(e)}
                    </button>
                  </li>`,
              )}
            </ol>
          </details>
        </div>
      </section>
      <!-- The controls come before the feed in the tab order on every layout. -->
      ${this.wide ? html`${feedCol} ${roster("red", game.red_team, redPlayers)}` : html`${feedCol} ${roster("blue", game.blue_team, bluePlayers)} ${roster("red", game.red_team, redPlayers)}`}
    `;
  }

  private cycleSpeed = () => {
    this.speed = this.speed === 10 ? 30 : this.speed === 30 ? 60 : 10;
  };

  /** Hover or tap on the map names the nearest champion (the cards carry the same, as text). */
  private onMapPointer = (e: PointerEvent) => {
    const host = e.currentTarget as HTMLElement;
    const r = host.getBoundingClientRect();
    const nick = this.rift?.tokenAt(e.clientX - r.left, e.clientY - r.top) ?? null;
    const p = nick ? playerByNick.get(nick) : undefined;
    const pa = p ? playersAt(this.t).find((x) => x.player.nickname === p.nickname) : undefined;
    this.tip =
      p && pa
        ? `${p.nickname} (${p.champion}, ${p.side === "blue" ? game.blue_team : game.red_team}) · ${pa.dead ? "morto" : zoneOf(pa.x, pa.y)}`
        : "";
  };

  /** Below 1280 px: the map's largest size that leaves it fully visible between the score bar
      and the fixed controls (the bars change height with text size and wrapping). */
  private fitMap = () => {
    if (this.wide) {
      // Largest square that fits the row's height and the width left by the three 250 px columns.
      const cell = this.renderRoot.querySelector<HTMLElement>(".map-cell");
      if (!cell) return;
      const fixed = window.matchMedia("(min-height: 860px)").matches;
      const byHeight = fixed ? cell.clientHeight - 30 : window.innerHeight * 0.62;
      const byWidth = this.clientWidth - 3 * 250 - 3 * 28;
      const size = Math.round(Math.max(260, Math.min(byHeight, byWidth, 680)));
      this.style.setProperty("--map-size", `${size}px`);
      return;
    }
    this.style.removeProperty("--map-size");
    const map = this.renderRoot.querySelector<HTMLElement>(".map");
    const tr = this.renderRoot.querySelector<HTMLElement>(".transport");
    if (!map || !tr) return;
    // The map's top on the page (it sits below the score bar, so its own size doesn't move it).
    const above = map.getBoundingClientRect().top + window.scrollY;
    // Fixed controls (and the phones' nav) cover the bottom; the tip line sits under the map.
    const below =
      getComputedStyle(tr).position === "fixed"
        ? window.innerHeight - tr.getBoundingClientRect().top + 30
        : 0;
    this.style.setProperty(
      "--free",
      `${Math.max(200, Math.round(window.innerHeight - above - below))}px`,
    );
  };

  protected override firstUpdated(): void {
    // Opened at a moment (5 s before it): name the event that is about to happen.
    this.nearEvent = markerEvents.find((e) => e.t >= this.t && e.t <= this.t + 6) ?? null;
    this.sizer = new ResizeObserver(this.fitMap);
    this.sizer.observe(this);
    for (const sel of [".hud-top", ".transport"]) {
      const el = this.renderRoot.querySelector(sel);
      if (el) this.sizer.observe(el);
    }
    window.addEventListener("resize", this.fitMap);
    this.fitMap();
    const mapHost = this.renderRoot.querySelector<HTMLElement>(".map")!;
    this.rift = new PixiRift(mapHost);
    void this.rift.ready.then(() => this.paintMap());
    const goldHost = this.renderRoot.querySelector<HTMLElement>(".gold")!;
    this.gold = this.makeGold(goldHost);
    this.ro = new ResizeObserver(() =>
      this.gold?.setSize({ width: goldHost.clientWidth, height: GOLD_HEIGHT }),
    );
    this.ro.observe(goldHost);
  }

  protected override updated(): void {
    this.paintMap();
    this.gold?.redraw(false, false);
  }

  private paintMap(): void {
    this.rift?.frame(playersAt(this.t), markerEvents, this.t);
  }

  private makeGold(host: HTMLElement): uPlot {
    const mins = goldDiff.map((d) => Math.min(d.minute, duration / 60));
    const pos = goldDiff.map((d) => Math.max(0, d.diff));
    const neg = goldDiff.map((d) => Math.min(0, d.diff));
    const max = Math.max(...goldDiff.map((d) => Math.abs(d.diff)), 500);
    const step = goldStep(max);
    const lim = max * 1.1;
    const splits: number[] = [];
    for (let v = -Math.floor(lim / step) * step; v <= lim; v += step) splits.push(v);
    const glyph = (
      ctx: CanvasRenderingContext2D,
      type: string,
      x: number,
      y: number,
      r: number,
    ) => {
      ctx.beginPath();
      if (type === "kill") {
        ctx.moveTo(x - r, y - r);
        ctx.lineTo(x + r, y + r);
        ctx.moveTo(x + r, y - r);
        ctx.lineTo(x - r, y + r);
        ctx.stroke();
        return;
      }
      // Shapes match the legend: ◆ dragon, ● grub, ⬢ herald, ■ baron, ★ atakhan, ▲ tower, ✦ inhibitor.
      const star = (points: number, inner: number) => {
        for (let i = 0; i < points * 2; i++) {
          const a = (i * Math.PI) / points - Math.PI / 2;
          const rr = i % 2 === 0 ? r * 1.2 : r * inner;
          ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
        }
      };
      if (type === "dragon")
        (ctx.moveTo(x, y - r), ctx.lineTo(x + r, y), ctx.lineTo(x, y + r), ctx.lineTo(x - r, y));
      else if (type === "void_grub") ctx.arc(x, y, r * 0.8, 0, Math.PI * 2);
      else if (type === "baron") ctx.rect(x - r, y - r, r * 2, r * 2);
      else if (type === "tower")
        (ctx.moveTo(x, y - r), ctx.lineTo(x + r, y + r), ctx.lineTo(x - r, y + r));
      else if (type === "atakhan") star(5, 0.45);
      else if (type === "inhibitor") star(4, 0.35);
      else
        for (let i = 0; i < 6; i++)
          ctx.lineTo(x + r * Math.cos((i * Math.PI) / 3), y + r * Math.sin((i * Math.PI) / 3));
      ctx.closePath();
      ctx.fill();
    };
    const opts: uPlot.Options = {
      width: Math.max(200, host.clientWidth),
      height: GOLD_HEIGHT,
      legend: { show: false },
      cursor: { y: false, points: { show: false }, drag: { x: false, y: false, setScale: false } },
      // The plot is fitted to the data; markers live in strips outside it: blue side in the top
      // padding, red side between the plot and the minute labels (pushed down by the axis gap).
      padding: [MARK_STRIP, 10, 0, 0],
      scales: { x: { time: false, range: [0, duration / 60] }, y: { range: [-lim, lim] } },
      axes: [
        {
          stroke: "#a09b8c",
          grid: { stroke: "#1e2328" },
          ticks: { show: false },
          gap: MARK_STRIP,
          size: MARK_STRIP + 18,
          values: (_u, s) => s.map((v) => `${v}'`),
          font: "13px Rajdhani, sans-serif",
          incrs: [5],
        },
        {
          stroke: "#a09b8c",
          grid: { stroke: "#1e2328" },
          ticks: { stroke: "#3c3c41" },
          splits: () => splits,
          values: (_u, s) => s.map((v) => signedK(v)),
          font: "13px Rajdhani, sans-serif",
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
      hooks: {
        draw: [
          (u) => {
            const ctx = u.ctx;
            const dpr = window.devicePixelRatio || 1;
            const top = u.bbox.top;
            const bot = u.bbox.top + u.bbox.height;
            ctx.save();
            ctx.lineWidth = 2 * dpr;
            for (const e of markerEvents) {
              const blue = e.team_id === blueTeamId;
              const x = u.valToPos(e.t / 60, "x", true);
              const lane = e.event_type === "kill" ? 7 : 19;
              const y = blue ? top - lane * dpr : bot + lane * dpr;
              const color = markColor(e);
              ctx.globalAlpha = 1;
              ctx.fillStyle = color;
              ctx.strokeStyle = color;
              glyph(ctx, e.event_type, x, y, (e.event_type === "kill" ? 3.5 : 5) * dpr);
            }
            ctx.globalAlpha = 1;
            const px = u.valToPos(this.t / 60, "x", true);
            // What has not happened yet is shaded, inside the plot only: markers keep full contrast.
            ctx.fillStyle = "#010a1399";
            ctx.fillRect(px, top, u.bbox.left + u.bbox.width - px, bot - top);
            ctx.strokeStyle = "#0ac8b9";
            ctx.lineWidth = 2 * dpr;
            ctx.beginPath();
            ctx.moveTo(px, top);
            ctx.lineTo(px, bot);
            ctx.stroke();
            ctx.restore();
          },
        ],
      },
    };
    const u = new uPlot(opts, [mins, pos, neg, goldDiff.map((d) => d.diff)], host);
    // The chart is the scrubber: press and drag (mouse, pen or touch) to move the time. Markers sit
    // in strips above (blue side) and below (red side) the plot, so the handlers are on the whole
    // chart and positions are measured against the plot; a press near a marker goes to that event.
    const rel = (ev: PointerEvent) => {
      const r = u.over.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(r.width, ev.clientX - r.left)),
        y: ev.clientY - r.top,
        h: r.height,
      };
    };
    const near = (x: number, y: number, h: number): GameEvent | null => {
      const strip = y < 0 ? "blue" : y > h ? "red" : null;
      let best: GameEvent | null = null;
      let bestD = strip ? 12 : 8;
      for (const e of markerEvents) {
        if (strip && (e.team_id === blueTeamId) !== (strip === "blue")) continue;
        const d = Math.abs(u.valToPos(e.t / 60, "x") - x);
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
      return best;
    };
    const at = (x: number) => u.posToVal(x, "x") * 60;
    // Mouse seeks on press. Touch waits: a tap seeks, a horizontal drag scrubs, and a vertical
    // swipe scrolls the page without moving the time.
    let dragging = false;
    let pending: { x: number; y: number; id: number } | null = null;
    const press = (ev: PointerEvent) => {
      const p = rel(ev);
      const e = near(p.x, p.y, p.h);
      if (e) this.seek(e.t, e, true);
      else this.seek(at(p.x));
    };
    host.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "mouse") {
        dragging = true;
        host.setPointerCapture(ev.pointerId);
        press(ev);
      } else pending = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
    });
    host.addEventListener("pointermove", (ev) => {
      if (pending) {
        const dx = Math.abs(ev.clientX - pending.x);
        const dy = Math.abs(ev.clientY - pending.y);
        if (dy > 8 && dy > dx) pending = null;
        else if (dx > 8) {
          host.setPointerCapture(pending.id);
          pending = null;
          dragging = true;
        }
      }
      const p = rel(ev);
      if (dragging) this.seek(at(p.x));
      else if (ev.pointerType === "mouse") this.nearEvent = near(p.x, p.y, p.h);
    });
    host.addEventListener("pointerup", (ev) => {
      if (pending) press(ev);
      pending = null;
      dragging = false;
    });
    host.addEventListener("pointercancel", () => {
      pending = null;
      dragging = false;
    });
    return u;
  }

  private toggle = () => {
    this.playing = !this.playing;
    if (this.playing) {
      if (this.t >= duration) this.t = 0;
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    } else cancelAnimationFrame(this.raf);
  };

  private loop = (now: number) => {
    if (!this.playing) return;
    this.t = Math.min(duration, this.t + ((now - this.last) / 1000) * this.speed);
    this.last = now;
    if (this.t >= duration) this.playing = false;
    if (this.playing) this.raf = requestAnimationFrame(this.loop);
  };

  private onSlide = (e: Event) => {
    this.t = Number((e.target as HTMLInputElement).value);
  };

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.wideQuery.removeEventListener("change", this.onWide);
    this.sizer?.disconnect();
    window.removeEventListener("resize", this.fitMap);
    cancelAnimationFrame(this.raf);
    this.rift?.destroy();
    this.gold?.destroy();
    this.ro?.disconnect();
  }
}
customElements.define("cz-replay", CzReplay);
