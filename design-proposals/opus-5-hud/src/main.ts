import '@fontsource-variable/cinzel';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import './tokens.css';
import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { answerById, answers, game } from './core/fixtures';
import { resolveChart, type ResolvedChart } from './core/chart';
import { chartIcon } from './icons';
import { cell, clock, columnLabel, roleNames } from './core/format';
import {
  ask,
  demoStates,
  examples,
  faq,
  immediateOutcome,
  initialDemoState,
  initialStatus,
  params,
  placeholder,
  riotNotice,
  statusLabel,
  type ApiError,
  type DemoState,
  type ServerStatus,
} from './core/mock';
import type { AnswerFixture } from './core/types';
import './charts';
import './replay';
import type { CzReplay } from './replay';

type View = { kind: 'home' } | { kind: 'none' } | { kind: 'answer'; fx: AnswerFixture } | { kind: 'replay'; m: number } | { kind: 'loading'; q: string; asleep: boolean } | { kind: 'error'; err: ApiError };
type Tab = 'chart' | 'data';

const TYPE: Record<string, string> = { bar: 'Barras', pie: 'Pizza', scatter: 'Dispersão', line: 'Linha', map: 'Mapa' };
/** Error codes of the API, worded for fans; an unknown code gets a generic title, never the raw code. */
const ERROR_TITLE: Record<string, string> = {
  RATE_LIMITED: 'Fila bloqueada',
  DAILY_LIMIT: 'Limite do dia atingido',
  NO_VALID_SQL: 'Pergunta não entendida',
  TIMEOUT: 'A resposta demorou demais',
  BUSY: 'Servidor ocupado',
  UNAVAILABLE: 'Servidor indisponível',
};

/** Why a wait happened, in plain words (the API's own message says "em instantes", which
    contradicts a countdown). Limits from the API: 5 per minute, 30 per hour, a daily budget. */
const LIMIT_REASON: Record<string, string> = {
  RATE_LIMITED: 'O limite é de 5 perguntas por minuto e 30 por hora.',
  DAILY_LIMIT: 'As perguntas de hoje acabaram; o limite volta amanhã.',
};

/** 42 -> "0:42", 3600 -> "1:00:00". */
function countdown(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** A chart is resolved once per answer, so typing a new question doesn't rebuild it. */
const chartCache = new WeakMap<AnswerFixture, ResolvedChart | null>();
function chartFor(fx: AnswerFixture): ResolvedChart | null {
  if (!chartCache.has(fx)) chartCache.set(fx, resolveChart(fx.chartHint, fx.response));
  return chartCache.get(fx)!;
}

/** Keys pressed on these keep their own meaning (Space presses a button, arrows move a tab...). */
const OWN_KEYS = 'textarea, input, select, button, a, summary, [role="tab"], [tabindex]:not([tabindex="-1"])';

class CzApp extends LitElement {
  static override properties = {
    view: { state: true },
    status: { state: true },
    tab: { state: true },
    question: { state: true },
    cooldown: { state: true },
    elapsed: { state: true },
    menu: { state: true },
    announce: { state: true },
    queue: { state: true },
    emptyAsk: { state: true },
    verdict: { state: true },
    sent: { state: true },
  };
  declare view: View;
  declare status: ServerStatus;
  declare tab: Tab;
  declare question: string;
  declare cooldown: number;
  declare elapsed: number;
  declare menu: boolean;
  /** A question running or finished while the person is on another page. */
  declare queue: 'none' | 'waiting' | 'ready' | 'failed';
  private queued: View | null = null;
  /** Polite live region: the answer, once, when it arrives. */
  declare announce: string;
  /** Set when a new answer arrives: focus moves to its heading after rendering. */
  private focusAnswer = false;
  /** Set when a question starts or fails: focus moves to the loading or error heading. */
  private focusView = false;
  /** The prototype's demo menu ("Estados") shows only with ?demo, a ?state/?status link or Shift+D. */
  private showDemo = ['demo', 'state', 'status'].some((k) => new URLSearchParams(location.search).has(k));
  /** The answer page the person was on, for "Sair da fila". */
  private lastAnswer: string | null = null;
  /** "Escreva uma pergunta." under the box after an empty submit (never asks on its own). */
  declare emptyAsk: boolean;
  /** Right/wrong feedback on the current answer: none yet, or the verdict picked. */
  declare verdict: 'right' | 'wrong' | null;
  declare sent: boolean;
  private demo: DemoState | null = initialDemoState();
  private abort: AbortController | null = null;
  private timers: number[] = [];

  static override styles = css`
    :host {
      display: grid;
      grid-template-columns: 100px 1fr;
      grid-template-rows: auto 1fr;
      min-height: 100vh;
    }
    @media (max-width: 760px) {
      :host {
        grid-template-columns: 1fr;
        padding-bottom: 64px;
      }
    }
    a {
      color: var(--hex);
    }
    :focus-visible {
      outline: 2px solid var(--hex);
      outline-offset: 2px;
    }
    .sr {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    /* ---------- rail ---------- */
    nav.rail {
      grid-row: 1 / 3;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 14px 0;
      background: var(--void);
      border-right: 1px solid var(--gold-5);
      position: sticky;
      top: 0;
      height: 100vh;
      box-sizing: border-box;
    }
    @media (max-width: 760px) {
      nav.rail {
        position: fixed;
        bottom: 0;
        top: auto;
        left: 0;
        right: 0;
        height: 64px;
        flex-direction: row;
        justify-content: space-around;
        padding: 0;
        border-right: 0;
        border-top: 1px solid var(--gold-4);
        z-index: 10;
      }
      .rail .logo {
        display: none;
      }
    }
    .logo {
      width: 38px;
      height: 38px;
      margin: 12px 0 22px;
      border: 2px solid var(--gold-3);
      transform: rotate(45deg);
      display: grid;
      place-items: center;
    }
    .logo span {
      transform: rotate(-45deg);
      font: 700 18px var(--display);
      color: var(--gold-2);
    }
    .rail a {
      display: grid;
      place-items: center;
      gap: 2px;
      width: 88px;
      padding-inline: 6px;
      box-sizing: border-box;
      padding: 10px 0;
      text-decoration: none;
      color: var(--ink-2);
      font: 700 13px/1 var(--ui);
      letter-spacing: 0.04em;
      text-transform: uppercase;
      border-left: 2px solid transparent;
    }
    .rail a.logo {
      width: 38px;
      padding: 0;
      border-left: 0;
    }
    .queue form {
      width: min(640px, 100%);
    }
    .rail a .ic {
      font-size: 20px;
      color: var(--gold-3);
    }
    .rail a[aria-current] {
      color: var(--gold-1);
      border-left-color: var(--hex);
      background: #0ac8b91f;
    }
    @media (max-width: 760px) {
      .rail a[aria-current] {
        border-left-color: transparent;
        border-top: 2px solid var(--hex);
      }
    }
    /* ---------- top bar ---------- */
    header.top {
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 12px clamp(16px, 3vw, 40px);
      border-bottom: 1px solid var(--gold-5);
      background: #010a13cc;
      position: sticky;
      top: 0;
      z-index: 5;
      backdrop-filter: blur(6px);
    }
    .crumb {
      font: 600 15px var(--ui);
      color: var(--gold-2);
    }
    .status {
      margin-left: auto;
      display: flex;
      align-items: center;
      gap: 8px;
      font: 700 13px var(--ui);
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ink-2);
    }
    .dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--ink-3);
    }
    .status[data-s='ready'] .dot {
      background: var(--ok);
    }
    .status[data-s='waking'] .dot,
    .status[data-s='checking'] .dot {
      background: var(--warn);
      animation: pulse 1s infinite;
    }
    .status[data-s='offline'] .dot,
    .status[data-s='unavailable'] .dot {
      background: var(--bad);
    }
    @keyframes pulse {
      50% {
        opacity: 0.3;
      }
    }
    .menu-btn {
      background: none;
      border: 1px solid var(--edge);
      color: var(--ink-3);
      font: 600 13px var(--ui);
      padding: 4px 8px;
      cursor: pointer;
    }
    .menu {
      position: absolute;
      right: 24px;
      top: 48px;
      background: var(--panel-solid);
      border: 1px solid var(--gold-3);
      padding: 10px;
      display: grid;
      gap: 6px;
      width: 260px;
      z-index: 20;
    }
    .menu p {
      margin: 6px 0 0;
      font: 700 13px var(--ui);
      letter-spacing: 0.12em;
      color: var(--ink-3);
      text-transform: uppercase;
    }
    .menu div {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .menu button {
      font: 600 13px var(--ui);
      color: var(--ink);
      background: #1e2328;
      border: 1px solid var(--edge);
      padding: 3px 7px;
      cursor: pointer;
    }
    main {
      padding: 32px clamp(16px, 3vw, 40px) 56px;
      min-width: 0;
    }
    /* ---------- shared HUD pieces ---------- */
    .frame {
      position: relative;
      background: var(--panel);
      border: 1px solid var(--gold-4);
      padding: 28px 32px;
    }
    @media (max-width: 760px) {
      .frame {
        padding: 20px 18px;
      }
    }
    .frame::before,
    .frame::after {
      content: '';
      position: absolute;
      width: 14px;
      height: 14px;
      border: 2px solid var(--gold-2);
    }
    .frame::before {
      top: -2px;
      left: -2px;
      border-right: 0;
      border-bottom: 0;
    }
    .frame::after {
      bottom: -2px;
      right: -2px;
      border-left: 0;
      border-top: 0;
    }
    h2.label {
      font-weight: 700;
    }
    .label:focus {
      outline: none;
    }
    .label:focus-visible {
      outline: 2px solid var(--hex);
    }
    /* Section titles: sentence case and a size step, not tracked caps (caps stay on buttons,
       the score bar and status tags, as in the game client). */
    .label {
      margin: 0 0 12px;
      font: 700 17px var(--ui);
      color: var(--gold-2);
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .label::after {
      content: '';
      flex: 1;
      height: 1px;
      background: var(--gold-5);
    }
    .btn-hex {
      font: 700 18px/1 var(--ui);
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: var(--gold-1);
      background: #12303e;
      border: 2px solid var(--hex);
      padding: 14px 34px;
      cursor: pointer;
      clip-path: polygon(12px 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 12px 100%, 0 50%);
    }
    /* clip-path cuts any outline, so focus draws inside the shape. */
    .btn-hex:focus-visible {
      /* Transparent, so it only shows in forced colors (where box-shadow is dropped). */
      outline: 3px solid transparent;
      outline-offset: -7px;
      color: #fff;
      background: #1e4a5c;
      box-shadow:
        inset 0 0 0 3px #f0e6d2,
        inset 0 0 0 5px var(--hex);
    }
    .btn-hex:hover {
      color: #fff;
      background: #1a4252;
    }
    .btn-hex:disabled {
      border-color: var(--ink-3);
      color: var(--ink-3);
      box-shadow: none;
      cursor: not-allowed;
    }
    /* ---------- home ---------- */
    .home {
      display: grid;
      gap: 22px;
      grid-template-columns: 1fr;
      align-items: start;
    }
    @media (min-width: 1100px) {
      .home {
        grid-template-columns: minmax(0, 2fr) minmax(300px, 1fr);
      }

    }
    h1 {
      margin: 0;
      font: 700 clamp(44px, 6vw, 84px) / 0.95 var(--display);
      letter-spacing: 0.04em;
      /* Solid gold, like the rest of the flat HUD. */
      color: var(--gold-2);
    }
    .sub {
      margin: 10px 0 26px;
      font: 600 20px/1.3 var(--ui);
      color: var(--ink-2);
    }
    form {
      display: grid;
      gap: 14px;
    }
    textarea {
      width: 100%;
      box-sizing: border-box;
      min-height: 84px;
      resize: vertical;
      background: #010a13;
      color: var(--ink);
      border: 1px solid var(--gold-3);
      padding: 12px 14px;
      font: 600 20px/1.35 var(--ui);
    }
    textarea:focus {
      outline: 2px solid var(--hex);
      outline-offset: 2px;
      border-color: var(--hex);
    }
    .pill {
      font: 700 13px var(--ui);
      letter-spacing: 0.04em;
      padding: 5px 10px;
      border: 1px solid var(--hex);
      background: #0ac8b922;
      color: var(--gold-1);
      cursor: pointer;
    }
    .pill.failed {
      border-color: var(--warn);
      background: #f0b23222;
    }
    .more {
      background: none;
      border: 0;
      padding: 4px 0;
      color: var(--hex);
      text-decoration: underline;
      cursor: pointer;
    }
    /* Phones: 44 px touch targets for the small text buttons; the feedback question on its own line. */
    @media (max-width: 760px) {
      .more,
      .pill,
      .ghost {
        min-height: 44px;
      }
      .fb-t {
        flex-basis: 100%;
      }
    }
    main:focus,
    [tabindex='-1']:focus {
      outline: none;
    }
    .crumb .short {
      display: none;
    }
    @media (max-width: 760px) {
      .crumb .long {
        display: none;
      }
      .crumb .short {
        display: inline;
      }
    }
    .side {
      display: grid;
      gap: 22px;
      align-content: start;
    }
    .hint {
      color: var(--ink-2);
      font-weight: 600;
    }
    .ex-t {
      margin-top: 26px;
    }
    .mission {
      width: 100%;
      text-align: left;
      font: inherit;
      cursor: pointer;
    }
    .mini-t.data-t {
      margin: 22px 0 6px;
    }
    .watch {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 16px;
      margin-top: 18px;
    }
    .watch .cta {
      margin-top: 0;
    }
    .watch-l {
      color: var(--ink-2);
      font: 600 15px var(--ui);
    }
    .back {
      display: inline-block;
      margin: 0 0 14px;
      color: var(--hex);
      font: 700 15px var(--ui);
      text-decoration: none;
    }
    .back:hover {
      text-decoration: underline;
    }
    .notes-box {
      margin-top: 12px;
    }
    .mini-t {
      margin: 0 0 4px;
      font: 700 15px var(--ui);
      color: var(--gold-2);
    }
    .notes.plain li::before {
      content: '';
    }
    .field-err {
      margin: -6px 0 0;
      min-height: 0;
      font: 700 14px var(--ui);
      color: var(--warn);
    }
    .field-err:empty {
      display: none;
    }
    .fb {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin: 18px 0 0;
      padding-top: 14px;
      border-top: 1px solid var(--line-2);
      color: var(--ink-2);
      font: 600 15px var(--ui);
    }
    .fb .ghost[aria-pressed='true'] {
      border-color: var(--hex);
      color: var(--gold-1);
    }
    .fb-form {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      width: 100%;
    }
    .fb-form textarea {
      flex: 1 1 240px;
      min-height: 0;
      font-size: 15px;
    }
    textarea.compact {
      min-height: 46px;
      max-height: 160px;
      font-size: 17px;
      field-sizing: content;
    }
    textarea::placeholder {
      color: var(--ink-3);
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .count {
      font: 600 13px var(--ui);
      color: var(--ink-3);
    }
    .missions {
      display: grid;
      grid-template-columns: 1fr;
      gap: 12px;
      margin-top: 24px;
      padding: 0;
      list-style: none;
    }
    .mission {
      display: grid;
      gap: 8px;
      padding: 14px;
      text-decoration: none;
      color: var(--ink);
      background: var(--panel-solid);
      border: 1px solid var(--edge);
      height: 100%;
      box-sizing: border-box;
    }
    @media (min-width: 600px) {
      .missions {
        grid-template-columns: 1fr 1fr;
      }
    }
    .mission:hover {
      border-color: var(--gold-3);
    }
    .mission .g {
      color: var(--hex);
      display: flex;
    }
    .mission b {
      font: 700 17px/1.2 var(--ui);
    }
    .mission small {
      font: 600 14px var(--ui);
      color: var(--gold-3);
    }
    details {
      border-bottom: 1px solid var(--line-2);
      padding: 10px 0;
    }
    summary {
      cursor: pointer;
      padding: 6px 0;
      font: 700 17px var(--ui);
      color: var(--gold-1);
    }
    details p {
      margin: 8px 0 0;
      color: var(--ink-2);
    }
    .spectate {
      display: grid;
      gap: 6px;
      text-decoration: none;
      color: var(--ink);
    }
    .spectate b {
      font: 700 24px/1.1 var(--display);
      color: var(--gold-1);
    }
    footer {
      grid-column: 2;
      padding: 18px clamp(16px, 3vw, 40px) 30px;
      border-top: 1px solid var(--gold-5);
      font-size: 13px;
      color: var(--ink-3);
    }
    @media (max-width: 760px) {
      footer {
        grid-column: 1;
      }
    }
    footer .legal {
      font-size: 13px;
      max-width: 90ch;
    }
    /* ---------- answer ---------- */
    /* minmax(0, 1fr): a wide table scrolls inside its box instead of widening the page. */
    .answer {
      display: grid;
      gap: 18px;
      grid-template-columns: minmax(0, 1fr);
    }
    .result,
    .history-nav {
      min-width: 0;
    }
    /* The result comes first in the DOM (and the tab order); on wide screens the other
       questions sit in the left column. */
    @media (min-width: 1100px) {
      .answer {
        grid-template-columns: 400px minmax(0, 1fr);
      }
      .result {
        grid-column: 2;
        grid-row: 1 / span 3;
      }
      .history-nav {
        grid-column: 1;
        grid-row: 1;
      }
    }
    .history {
      display: grid;
      gap: 6px;
      align-content: start;
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .history a {
      display: grid;
      grid-template-columns: 34px 1fr;
      gap: 10px;
      align-items: center;
      padding: 10px;
      text-decoration: none;
      color: var(--ink-2);
      background: #010a13aa;
      border: 1px solid var(--edge);
      border-left: 3px solid var(--line-2);
      font: 600 14px/1.25 var(--ui);
    }
    .history a[aria-current] {
      color: var(--gold-1);
      border-left-color: var(--hex);
      background: #0ac8b91a;
    }
    .history .g {
      color: var(--gold-3);
      display: flex;
      justify-content: center;
    }
    /* Phones and tablets: the answer first, other questions after it as a plain list. */
    .more {
      margin: 8px 0 0;
      font: 600 14px var(--ui);
    }
    .next-t {
      margin-top: 26px;
    }
    .wait {
      margin: 0;
      color: var(--ink-2);
    }
    .wait .timer {
      display: inline;
      font-size: 28px;
    }
    .q {
      margin: 0;
      font: 600 15px var(--ui);
      color: var(--ink-3);
      letter-spacing: 0.04em;
    }
    .a {
      margin: 6px 0 0;
      font: 700 clamp(22px, 2.6vw, 30px) / 1.2 var(--ui);
      color: var(--gold-1);
    }
    .items {
      counter-reset: none;
      list-style: none;
      margin: 16px 0 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      gap: 6px;
    }
    .items li {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 10px;
      background: #010a13;
      border: 1px solid var(--edge);
    }
    .items li:first-child {
      border-color: var(--gold-3);
    }
    .items b {
      color: var(--hex);
      font-variant-numeric: tabular-nums;
    }
    .notes {
      margin: 14px 0 0;
      padding: 0;
      list-style: none;
      display: grid;
      gap: 4px;
      font-size: 14px;
      color: var(--ink-2);
    }
    /* A small diamond at the text's size (the glyph was larger than the line). */
    .notes li::before {
      content: '';
      display: inline-block;
      width: 5px;
      height: 5px;
      margin: 0 9px 2px 2px;
      background: var(--gold-3);
      transform: rotate(45deg);
      vertical-align: middle;
    }
    .tabs {
      display: flex;
      gap: 0;
      border-bottom: 1px solid var(--gold-4);
      margin: 18px 0 14px;
    }
    .tabs button {
      font: 700 16px var(--ui);
      color: var(--ink-2);
      background: none;
      border: 0;
      border-bottom: 2px solid transparent;
      padding: 10px 16px;
      cursor: pointer;
    }
    .tabs button[aria-selected='true'] {
      color: var(--gold-1);
      border-bottom-color: var(--hex);
    }
    .tabs button:disabled {
      color: var(--ink-3);
      cursor: default;
    }
    .cta {
      display: inline-block;
      margin-top: 14px;
      text-decoration: none;
    }
    .nochart {
      color: var(--ink-2);
      font: 600 18px var(--ui);
      padding: 30px 0;
    }
    .tbl-wrap {
      overflow: auto;
      max-height: 460px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font: 600 15px var(--ui);
      font-variant-numeric: tabular-nums;
    }
    th {
      text-align: left;
      position: sticky;
      top: 0;
      background: var(--panel-solid);
      color: var(--gold-2);
      font-size: 13px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      padding: 8px 10px;
      border-bottom: 1px solid var(--gold-4);
    }
    td {
      padding: 6px 10px;
      border-bottom: 1px solid var(--line);
      white-space: nowrap;
    }
    td.n,
    th.n {
      text-align: right;
    }
    tr:hover td {
      background: #0ac8b911;
    }
    /* ---------- states ---------- */
    .queue {
      display: grid;
      place-items: center;
      gap: 14px;
      padding: 50px 20px;
      text-align: center;
    }
    .ring {
      width: 120px;
      height: 120px;
      border-radius: 50%;
      border: 3px solid var(--gold-5);
      border-top-color: var(--hex);
      border-right-color: var(--gold-2);
      animation: spin 1.2s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .ring,
      .status .dot,
      .status[data-s] .dot {
        animation: none;
      }
    }
    /* Short viewports (400% zoom, landscape phones): no fixed or sticky bars eating the screen. */
    @media (max-height: 500px) {
      header.top,
      nav.rail {
        position: static;
      }
      nav.rail {
        height: auto;
      }
      :host {
        padding-bottom: 0;
      }
    }
    .answer-head {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .answer-head .label {
      flex: 1;
    }
    .ghost.small {
      padding: 6px 12px;
      margin-bottom: 12px;
    }
    .empty-t {
      margin: 0;
      font: 700 28px var(--display);
      color: var(--gold-1);
    }
    .queue h2 {
      margin: 0;
      font: 700 28px var(--display);
      color: var(--gold-1);
    }
    .timer {
      font: 700 40px/1 var(--ui);
      color: var(--hex);
      font-variant-numeric: tabular-nums;
    }
    .queue p {
      margin: 0;
      color: var(--ink-2);
      max-width: 46ch;
    }
    .ghost {
      font: 700 13px var(--ui);
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--ink-2);
      background: none;
      border: 1px solid var(--edge);
      padding: 8px 18px;
      cursor: pointer;
    }
    .err h2 {
      color: var(--bad);
    }
    .err.rate h2 {
      color: var(--warn);
    }
    .err .timer {
      color: var(--warn);
    }
  `;

  constructor() {
    super();
    this.status = initialStatus();
    this.tab = 'chart';
    this.question = '';
    this.cooldown = 0;
    this.elapsed = 0;
    this.menu = false;
    this.announce = '';
    this.queue = 'none';
    this.emptyAsk = false;
    this.verdict = null;
    this.sent = false;
    this.view = this.fromUrl();
    window.addEventListener('popstate', () => {
      this.view = this.fromUrl();
      // Back and Forward land on the page's heading, like links do.
      if (this.view.kind === 'answer') this.focusAnswer = true;
      else this.focusView = true;
    });
    document.addEventListener('keydown', (e) => this.onKey(e));
    if (this.demo && this.view.kind === 'home') {
      const now = immediateOutcome(this.demo, placeholder);
      this.question = placeholder;
      if (!now) void this.submit(placeholder);
      else this.view = now.kind === 'error' ? this.errorView(now.error) : { kind: 'answer', fx: now.fixture };
    }
  }

  private fromUrl(): View {
    const p = params();
    if (p.has('respostas')) return { kind: 'none' };
    // The replay opens at the start unless the link names a minute.
    // The replay is opened from an answer: ?t= is the moment in seconds (it starts 5 s before it,
    // so the play is seen), ?m= a minute; neither means the start.
    if (p.get('view') === 'replay') {
      const t = p.get('t');
      return { kind: 'replay', m: t !== null ? Math.max(0, Number(t) - 5) / 60 : Number(p.get('m') ?? 0) };
    }
    const fx = answerById(p.get('a'));
    if (fx) {
      this.lastAnswer = `?a=${fx.id}`;
      this.tab = p.get('tab') === 'data' ? 'data' : 'chart';
      return { kind: 'answer', fx };
    }
    return { kind: 'home' };
  }

  private go(url: string, e?: Event): void {
    e?.preventDefault();
    // A question keeps running while the person looks around; only "Sair da fila" cancels it.
    history.pushState(null, '', url);
    this.view = this.fromUrl();
    this.resetFeedback();
    if (this.view.kind === 'answer') {
      this.focusAnswer = true;
      this.announce = `Resposta: ${this.view.fx.response.answer}`;
      this.lastAnswer = url;
    } else {
      // Home and replay: focus the page's heading, so keyboard and screen-reader users land there.
      this.focusView = true;
      this.announce = '';
    }
    window.scrollTo({ top: 0 });
  }

  /** Leaving the queue (link, Back, "Sair da fila") cancels the question: it must not pop up later. */
  private stopQuestion(): void {
    this.abort?.abort();
    this.timers.forEach((t) => window.clearInterval(t));
  }

  /** "Sair da fila": back to the answer the person came from (or home), with the question kept. */
  private leaveQueue = () => {
    this.stopQuestion();
    this.queue = 'none';
    const q = this.question;
    this.go(this.lastAnswer ?? '?');
    this.question = q;
    this.focusView = false;
    this.focusAnswer = false;
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('textarea')?.focus());
  };

  /** Examples only fill the box, as on the live site: each question spends budget. */
  private fillQuestion(q: string): void {
    this.question = q;
    this.emptyAsk = false;
    void this.updateComplete.then(() => {
      const area = this.renderRoot.querySelector<HTMLTextAreaElement>('textarea');
      area?.focus();
      area?.setSelectionRange(q.length, q.length);
    });
  }

  private resetFeedback(): void {
    this.verdict = null;
    this.sent = false;
  }

  private onKey(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey) return; // browser shortcuts (Alt+← is Back)
    if (e.key === 'Escape' && this.menu) {
      this.menu = false;
      this.renderRoot.querySelector<HTMLElement>('.menu-btn')?.focus();
      return;
    }
    // Only when nothing interactive has focus: Space on a button must press that button.
    const target = e.composedPath()[0] as HTMLElement | undefined;
    if (target?.closest?.(OWN_KEYS)) return;
    if (this.view.kind === 'replay') {
      const r = this.renderRoot.querySelector<CzReplay>('cz-replay');
      if (r?.key(e)) e.preventDefault();
    }
    if (e.shiftKey && e.key === 'D') {
      this.showDemo = true;
      this.menu = !this.menu;
    }
  }

  private errorView(err: ApiError): View {
    if (err.retryAfter) {
      this.cooldown = err.retryAfter;
      const id = window.setInterval(() => {
        this.cooldown = Math.max(0, this.cooldown - 1);
        if (this.cooldown === 0) {
          window.clearInterval(id);
          this.announce = 'Você já pode perguntar de novo.';
        }
      }, 1000);
    }
    return { kind: 'error', err };
  }

  private async submit(q: string, fx?: AnswerFixture): Promise<void> {
    if (this.cooldown > 0) return;
    this.abort?.abort();
    this.abort = new AbortController();
    const asleep = this.demo === 'asleep';
    if (asleep) this.status = 'waking';
    this.question = q;
    this.elapsed = 0;
    this.timers.forEach((t) => window.clearInterval(t));
    const start = performance.now();
    this.timers = [window.setInterval(() => (this.elapsed = Math.floor((performance.now() - start) / 1000)), 1000)];
    this.view = { kind: 'loading', q, asleep };
    this.queue = 'waiting';
    this.queued = null;
    this.focusView = true;
    this.announce = asleep ? 'Acordando o servidor. Pode levar até 2 minutos.' : 'Procurando a resposta.';
    try {
      const out = await ask(q, this.demo, fx ? 900 : 1600, this.abort.signal);
      if (asleep) this.status = 'ready';
      this.timers.forEach((t) => window.clearInterval(t));
      // Still on the queue page: show the result. Elsewhere: keep it and offer it in the top bar.
      const here = this.view.kind === 'loading';
      if (out.kind === 'error') {
        const v = this.errorView(out.error);
        if (here) {
          this.view = v;
          this.focusView = true;
          this.announce = '';
          this.queue = 'none';
        } else {
          this.queued = v;
          this.queue = 'failed';
          this.announce = 'Sua pergunta não deu certo. Veja no topo da página.';
        }
      } else {
        this.lastAnswer = `?a=${out.fixture.id}`;
        if (here) {
          // Elsewhere the box may hold something new the person is typing: leave it alone.
          this.question = '';
          if (answers.includes(out.fixture)) history.pushState(null, '', `?a=${out.fixture.id}`);
          this.showAnswer(out.fixture);
          this.queue = 'none';
        } else {
          this.queued = { kind: 'answer', fx: out.fixture };
          this.queue = 'ready';
          this.announce = 'Sua resposta chegou. Veja no topo da página.';
        }
      }
    } catch {
      /* aborted */
    }
  }

  private showAnswer(fx: AnswerFixture): void {
    this.tab = 'chart';
    this.view = { kind: 'answer', fx };
    this.focusAnswer = true;
    this.announce = `Resposta: ${fx.response.answer}`;
    this.resetFeedback();
  }

  /** The top-bar pill: back to the queue, or to the answer or error that arrived meanwhile. */
  private openQueued = () => {
    const v = this.queued;
    if (this.queue === 'waiting') {
      this.view = { kind: 'loading', q: this.question, asleep: this.demo === 'asleep' };
      this.focusView = true;
      return;
    }
    this.queue = 'none';
    this.queued = null;
    if (!v) return;
    if (v.kind === 'answer') {
      history.pushState(null, '', `?a=${v.fx.id}`);
      this.showAnswer(v.fx);
    } else {
      this.view = v;
      this.focusView = true;
    }
  };

  private onSubmit = (e: Event) => {
    e.preventDefault();
    // An empty box never asks anything (each question spends budget): it says what to do.
    const q = this.question.trim();
    this.emptyAsk = q === '';
    if (q) void this.submit(q);
    else this.renderRoot.querySelector<HTMLElement>('textarea')?.focus();
  };

  private onAreaKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      (e.target as HTMLTextAreaElement).form?.requestSubmit();
    }
  };

  private pickDemo(d: DemoState | null): void {
    this.demo = d;
    this.menu = false;
    history.pushState(null, '', d ? `?state=${d}` : '?');
    if (d) void this.submit(placeholder);
    else this.view = { kind: 'home' };
  }

  /** Fragment links don't reach into the shadow root, so the skip link moves focus itself. */
  /** The page's skip link (in index.html) can't reach into the shadow root by fragment. */
  focusMain(): void {
    this.renderRoot.querySelector<HTMLElement>('#main')?.focus();
  }

  /** Tabs live in the URL too, so a shared link opens the same view. */
  private setTab(tab: Tab): void {
    this.tab = tab;
    const u = new URL(location.href);
    if (tab === 'data') u.searchParams.set('tab', 'data');
    else u.searchParams.delete('tab');
    history.replaceState(null, '', u);
  }

  private toggleMenu = () => {
    this.menu = !this.menu;
    if (this.menu) void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('.menu button')?.focus());
  };

  /** Tabs pattern: arrows move between enabled tabs and select them. */
  private onTabKey = (e: KeyboardEvent, hasChart: boolean) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return; // browser shortcuts (Alt+← is Back)
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || !hasChart) return;
    e.preventDefault();
    this.setTab(e.key === 'Home' ? 'chart' : e.key === 'End' ? 'data' : this.tab === 'chart' ? 'data' : 'chart');
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(`#tab-${this.tab}`)?.focus());
  };

  protected override updated(changed: PropertyValues): void {
    if (changed.has('view')) {
      const v = this.view;
      document.title =
        v.kind === 'replay' ? `Replay: ${game.blue_team} × ${game.red_team} · cblolz` : v.kind === 'answer' ? `${v.fx.question} · cblolz` : v.kind === 'loading' ? 'Procurando a resposta · cblolz' : v.kind === 'error' ? 'Aviso · cblolz' : 'cblolz: o analista de bolso do CBLOL';
    }
    if (this.focusAnswer) {
      this.focusAnswer = false;
      this.renderRoot.querySelector<HTMLElement>('#answer-title')?.focus();
    }
    if (this.focusView) {
      this.focusView = false;
      this.renderRoot.querySelector<HTMLElement>('#view-title')?.focus();
    }
  }

  private askForm(compact = false) {
    return html`<form @submit=${this.onSubmit} novalidate>
      <label class="sr" for="q">Pergunta</label>
      <textarea
        id="q"
        class=${compact ? 'compact' : ''}
        rows=${compact ? 2 : 3}
        maxlength="500"
        placeholder=${placeholder}
        aria-invalid=${this.emptyAsk ? 'true' : 'false'}
        aria-describedby="q-err"
        .value=${this.question}
        @input=${(e: Event) => ((this.question = (e.target as HTMLTextAreaElement).value), (this.emptyAsk = false))}
        @keydown=${this.onAreaKey}
      ></textarea>
      <p class="field-err" id="q-err" role="alert">${this.emptyAsk ? 'Escreva uma pergunta.' : ''}</p>
      <div class="row">
        <span class="count">${this.question.length}/500</span>
        <button class="btn-hex" type="submit" ?disabled=${this.cooldown > 0}>${this.cooldown > 0 ? `Aguarde ${countdown(this.cooldown)}` : 'Perguntar'}</button>
      </div>
    </form>`;
  }

  private home() {
    return html`<div class="home">
      <section class="frame hero">
        <h1 id="view-title" tabindex="-1">cblolz</h1>
        <p class="sub">Pergunte sobre o CBLOL de 2022 a 2026: splits, playoffs e promoções.</p>
        ${this.askForm()}
        <h2 class="label ex-t" id="ex-t">Exemplos <span class="hint">(toque para preencher)</span></h2>
        <ul class="missions" aria-labelledby="ex-t">
          ${examples.map((ex) => {
            const fx = answerById(ex.id)!;
            return html`<li>
              <button class="mission" type="button" @click=${() => this.fillQuestion(fx.question)}>
                <b>${fx.question}</b>
                <small>${TYPE[fx.chartHint?.type ?? ''] ?? 'Texto'}</small>
              </button>
            </li>`;
          })}
        </ul>
      </section>
      <div class="side">
      <section class="frame" aria-labelledby="faq-t">
        <h2 class="label" id="faq-t">Perguntas frequentes</h2>
        ${faq.map((f) => html`<details><summary>${f.q}</summary><p>${f.a}</p></details>`)}
      </section>
      </div>
    </div>`;
  }

  private answer(fx: AnswerFixture) {
    const r = fx.response;
    const rc = chartFor(fx);
    const tab: Tab = rc ? this.tab : 'data';
    // With a chart, the tiles keep to the top 5; the rest is one tap away in Dados.
    // With a chart, the tiles would only repeat it: they show for text answers alone.
    const tiles = rc ? [] : r.items;
    const history = html`<nav class="history-nav" aria-labelledby="hist-t">
      <h2 class="label hist-t" id="hist-t">Outras perguntas</h2>
      <ol class="history">
        ${answers.map(
          (a) => html`<li>
            <a href="?a=${a.id}" aria-current=${a.id === fx.id ? 'page' : nothing} @click=${(e: Event) => this.go(`?a=${a.id}`, e)}>
              <span class="g">${chartIcon(a.chartHint?.type)}</span><span>${a.question}</span>
            </a>
          </li>`,
        )}
      </ol>
    </nav>`;
    return html`<div class="answer">
      <h1 class="sr">Respostas</h1>
      <section class="frame result" aria-labelledby="answer-title">
        <div class="answer-head">
          <h2 class="label" id="answer-title" tabindex="-1">Resposta</h2>
          <button class="ghost small" @click=${this.toFollowUp}>Nova pergunta</button>
        </div>
        <p class="q"><span class="sr">Pergunta: </span>${fx.question}</p>
        <p class="a">${r.answer}</p>
        ${r.game ? this.watch(r.game) : nothing}
        ${tiles.length ? html`<ol class="items" aria-label="Destaques">${tiles.map((it) => html`<li><span>${it.label}</span><b>${it.value}</b></li>`)}</ol>` : nothing}
        ${r.assumptions.length
          ? html`<div class="notes-box">
              <h3 class="mini-t">Suposições</h3>
              <ul class="notes">${r.assumptions.map((n) => html`<li>${n}</li>`)}</ul>
            </div>`
          : nothing}
        ${r.notes.length
          ? html`<div class="notes-box">
              <h3 class="mini-t">Observações</h3>
              <ul class="notes plain">${r.notes.map((n) => html`<li>${n}</li>`)}</ul>
            </div>`
          : nothing}
        <!-- Tabs only when there is a chart; otherwise the data comes straight under a heading. -->
        ${rc
          ? html`<div class="tabs" role="tablist" aria-label="Ver como" @keydown=${(e: KeyboardEvent) => this.onTabKey(e, true)}>
              <button role="tab" id="tab-chart" aria-controls="panel" aria-selected=${String(tab === 'chart')} tabindex=${tab === 'chart' ? 0 : -1} @click=${() => this.setTab('chart')}>Gráfico de ${TYPE[rc.type]!.toLowerCase()}</button>
              <button role="tab" id="tab-data" aria-controls="panel" aria-selected=${String(tab === 'data')} tabindex=${tab === 'data' ? 0 : -1} @click=${() => this.setTab('data')}>Dados (${r.data.rows.length})</button>
            </div>`
          : html`<h3 class="mini-t data-t" id="tab-data">Dados (${r.data.rows.length})</h3>`}
        <div role=${rc ? 'tabpanel' : 'region'} id="panel" aria-labelledby=${tab === 'chart' && rc ? 'tab-chart' : 'tab-data'}>
          ${tab === 'chart' && rc
            ? html`<cz-chart .chart=${rc}></cz-chart>`
            : r.data.rows.length
              ? html`<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela de dados">
                  <table>
                    <thead><tr>${r.data.columns.map((c, i) => html`<th class=${typeof r.data.rows[0]?.[i] === 'number' ? 'n' : ''} scope="col">${columnLabel(c)}</th>`)}</tr></thead>
                    <tbody>${r.data.rows.map((row) => html`<tr>${row.map((v, ci) => html`<td class=${typeof v === 'number' ? 'n' : ''}>${typeof v === 'string' ? (roleNames[v] ?? v) : typeof v === 'number' && /segundo|second/i.test(r.data.columns[ci] ?? '') ? clock(v) : cell(v)}</td>`)}</tr>`)}</tbody>
                  </table>
                </div>`
              : html`<p class="nochart">Nenhum resultado para esta pergunta. Tente outro ano, time ou jogador.</p>`}
        </div>
        ${this.feedback()}
        <h2 class="label next-t">Nova pergunta</h2>
        ${this.askForm(true)}
      </section>
      ${history}
    </div>`;
  }

  /** The answer is about one game: open its replay, at the moment when the answer names one. */
  private watch(g: { id: string; label: string; t?: number }) {
    const url = g.t !== undefined ? `?view=replay&t=${g.t}` : '?view=replay';
    return html`<div class="watch">
      <a class="cta btn-hex" href=${url} @click=${(e: Event) => this.go(url, e)}>${g.t !== undefined ? `Assistir ao lance (${clock(g.t)})` : 'Assistir ao jogo'}</a>
      <span class="watch-l">${g.label}</span>
    </div>`;
  }

  /** Same flow as the real site: "Certa" sends at once; "Errada" opens an optional comment. */
  private feedback() {
    if (this.sent) return html`<p class="fb" id="fb-done" tabindex="-1" role="status">Obrigado.</p>`;
    return html`<div class="fb" role="group" aria-labelledby="fb-t">
      <span class="fb-t" id="fb-t">A resposta está certa?</span>
      <button class="ghost" aria-pressed=${String(this.verdict === 'right')} @click=${() => ((this.verdict = 'right'), this.sendFeedback())}>Certa</button>
      <button class="ghost" aria-pressed=${String(this.verdict === 'wrong')} aria-expanded=${String(this.verdict === 'wrong')} aria-controls="fb-form" @click=${this.openWrong}>Errada</button>
      ${this.verdict === 'wrong'
        ? html`<form class="fb-form" id="fb-form" @submit=${(e: Event) => (e.preventDefault(), this.sendFeedback())}>
            <textarea rows="2" maxlength="1000" placeholder="O que está errado? (opcional)" aria-label="O que está errado"></textarea>
            <button class="ghost" type="submit">Enviar</button>
          </form>`
        : nothing}
    </div>`;
  }

  /** The buttons go away once sent, so focus moves to the thanks. */
  private sendFeedback(): void {
    this.sent = true;
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('#fb-done')?.focus());
  }

  private openWrong = () => {
    this.verdict = 'wrong';
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('.fb-form textarea')?.focus());
  };

  /** "Respostas" before any question: say so and lead to the box. */
  private noAnswers() {
    return html`<section class="frame queue">
      <h1 id="view-title" tabindex="-1" class="empty-t">Nenhuma pergunta ainda</h1>
      <p>As respostas desta visita aparecem aqui.</p>
      <button class="btn-hex" @click=${this.toAsk}>Fazer uma pergunta</button>
    </section>`;
  }

  /** Jumps to the follow-up box under a long answer. */
  private toFollowUp = () => {
    const area = this.renderRoot.querySelector<HTMLElement>('.result textarea');
    area?.focus();
    area?.scrollIntoView({ block: 'center' });
  };

  private toAsk = () => {
    this.go('?');
    this.focusView = false;
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('textarea')?.focus());
  };

  private loading(q: string, asleep: boolean) {
    const mm = `${Math.floor(this.elapsed / 60)}:${String(this.elapsed % 60).padStart(2, '0')}`;
    return html`<section class="frame queue">
      <h1 class="sr">Na fila</h1>
      <div class="ring" aria-hidden="true"></div>
      <h2 id="view-title" tabindex="-1">${asleep ? 'Acordando o servidor' : 'Procurando a resposta'}</h2>
      <div class="timer" aria-hidden="true">${mm}</div>
      <p>${asleep ? 'Tempo estimado 0:40 (até 2:00). O servidor gratuito dorme quando ninguém usa.' : html`“${q}”<br />Costuma levar uns 10 s.`}</p>
      <button class="ghost" @click=${this.leaveQueue}>Sair da fila</button>
    </section>`;
  }

  private error(err: ApiError) {
    const waits = err.retryAfter !== undefined;
    return html`<section class="frame queue err ${waits ? 'rate' : ''}">
      <h1 class="sr">Aviso</h1>
      <!-- Focus moves to the title (focusView), which is announced once; no alert role on top. -->
      <h2 id="view-title" tabindex="-1">${ERROR_TITLE[err.error] ?? 'Algo deu errado'}</h2>
      ${waits ? nothing : html`<p>${err.message}</p>`}
      ${waits && LIMIT_REASON[err.error] ? html`<p>${LIMIT_REASON[err.error]}</p>` : nothing}
      ${waits
        ? html`<p class="wait">${this.cooldown > 0 ? html`Você pode perguntar de novo em <span class="timer">${countdown(this.cooldown)}</span>` : html`<span class="timer">Liberada</span>`}</p>`
        : nothing}
      ${this.askForm(true)}
    </section>`;
  }

  override render() {
    const v = this.view;
    // The replay belongs to an answer, so "Respostas" stays current there.
    const cur = v.kind === 'home' ? 'home' : 'answer';
    const crumb = v.kind === 'replay' ? `Replay: ${game.tournament}, final, jogo 5` : v.kind === 'answer' || v.kind === 'none' ? 'Respostas' : v.kind === 'loading' ? 'Na fila' : v.kind === 'error' ? 'Aviso' : 'Início';
    return html`
      <nav class="rail" aria-label="Principal">
        <a class="logo" href="?" @click=${(e: Event) => this.go('?', e)} aria-label="cblolz, início"><span>c</span></a>
        <a href="?" aria-current=${cur === 'home' ? 'page' : nothing} @click=${(e: Event) => this.go('?', e)}><span class="ic" aria-hidden="true">⌂</span>Início</a>
        <a href=${this.lastAnswer ?? '?respostas'} aria-current=${cur === 'answer' ? 'page' : nothing} @click=${(e: Event) => this.go(this.lastAnswer ?? '?respostas', e)}><span class="ic" aria-hidden="true">◈</span>Respostas</a>
      </nav>
      <header class="top">
        <span class="crumb"><span class="long">${crumb}</span><span class="short" aria-hidden="true">${v.kind === 'replay' ? 'Replay' : crumb}</span></span>
        ${this.queue !== 'none' && !(this.queue === 'waiting' && v.kind === 'loading')
          ? html`<button class="pill ${this.queue}" @click=${this.openQueued}>
              ${this.queue === 'waiting' ? 'Na fila: procurando a resposta' : this.queue === 'ready' ? 'Resposta pronta: ver' : 'A pergunta falhou: ver'}
            </button>`
          : nothing}
        <span class="status" data-s=${this.status} role="status"><span class="dot" aria-hidden="true"></span>${statusLabel[this.status]}</span>
        ${this.showDemo
          ? html`<button class="menu-btn" aria-expanded=${String(this.menu)} aria-controls="menu" @click=${this.toggleMenu}>Estados</button>`
          : nothing}
        ${this.menu
          ? html`<div class="menu" id="menu" role="group" aria-label="Mostrar estados (demonstração)">
              <p>Pergunta</p>
              <div>${demoStates.map((d) => html`<button @click=${() => this.pickDemo(d.id)}>${d.label}</button>`)}<button @click=${() => this.pickDemo(null)}>Normal</button></div>
              <p>Servidor</p>
              <div>${(Object.keys(statusLabel) as ServerStatus[]).map((s) => html`<button @click=${() => (this.status = s)}>${statusLabel[s]}</button>`)}</div>
            </div>`
          : nothing}
      </header>
      <main id="main" tabindex="-1">
        ${v.kind === 'home'
          ? this.home()
          : v.kind === 'answer'
            ? this.answer(v.fx)
            : v.kind === 'none'
              ? this.noAnswers()
            : v.kind === 'replay'
              ? html`<h1 class="sr" id="view-title" tabindex="-1">Replay: ${game.blue_team} × ${game.red_team}, ${game.tournament}, final, jogo 5</h1>
                  ${this.lastAnswer
                    ? html`<a class="back" href=${this.lastAnswer} @click=${(e: Event) => this.go(this.lastAnswer!, e)}><span aria-hidden="true">←</span> Voltar à resposta</a>`
                    : nothing}
                  <cz-replay .t=${v.m * 60}></cz-replay>`
              : v.kind === 'loading'
                ? this.loading(v.q, v.asleep)
                : this.error(v.err)}
      </main>
      <p class="sr" aria-live="polite">${this.announce}</p>
      <footer>
        <p>Dados do <a href="https://lol.fandom.com" rel="noopener">Leaguepedia</a>, sob <a href="https://creativecommons.org/licenses/by-sa/3.0/deed.pt-br" rel="noopener license">CC BY-SA 3.0</a>.</p>
        <p class="legal" lang="en">${riotNotice}</p>
      </footer>
    `;
  }
}
customElements.define('cz-app', CzApp);

document.querySelector('.skip-link')?.addEventListener('click', (e) => {
  e.preventDefault();
  document.querySelector<CzApp>('cz-app')?.focusMain();
});
