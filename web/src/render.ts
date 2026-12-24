/**
 * The result area. Everything the API returns (the answer, the rows, the assumptions) was written by
 * an LLM and may hold anything, so it only ever reaches the page as text: lit-html escapes every
 * interpolated value (it sets text, never HTML), and nothing here uses unsafeHTML.
 */
import { html, nothing, render, svg, type TemplateResult } from "lit";
import type { AnswerData, AnswerItem, AskResponse, GameRef } from "./answer";
import type { AskError } from "./api";
import type { SavedAnswer } from "./history";
import { clock } from "./chart/chart-format";
import type { CzChart } from "./chart/chart-element";
import "./chart/chart-element";
import { resolveChart, type ResolvedChart } from "./chart/resolve";
import { CONTROL, type ControlName } from "./control-icons";
import { columnLabel, formatCell, formatWait, isNumericColumn } from "./format";

type Child = Node | string | null | undefined | false;

/** A new element with classes, text-only children and plain attributes (used by feedback.ts). */
export function h(
  tag: string,
  props: { class?: string; text?: string; attrs?: Record<string, string> } = {},
  ...children: Child[]
): HTMLElement {
  const element = document.createElement(tag);
  if (props.class) {
    element.className = props.class;
  }
  if (props.text !== undefined) {
    element.textContent = props.text;
  }
  for (const [name, value] of Object.entries(props.attrs ?? {})) {
    element.setAttribute(name, value);
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) {
      continue;
    }
    element.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return element;
}

/** Renders a template and returns its single top element. */
function toElement(template: TemplateResult): HTMLElement {
  const holder = document.createElement("div");
  render(template, holder);
  const element = holder.firstElementChild;
  if (!(element instanceof HTMLElement)) {
    throw new Error("A view must have one top element");
  }
  return element;
}

/** "Assistir ao jogo", or "Assistir ao lance (m:ss)" when the row is about a play. */
function replayLabel(game: GameRef): string {
  return game.t === null ? "Assistir ao jogo" : `Assistir ao lance (${clock(game.t)})`;
}

/** The button that opens the replay of row `index`'s game (app.ts listens for it). */
function replayButton(game: GameRef, index: number, short: boolean): TemplateResult {
  const text = short
    ? game.t === null
      ? "Assistir"
      : `Lance ${clock(game.t)}`
    : replayLabel(game);
  return html`<button
    class="btn-replay"
    type="button"
    data-replay=${index}
    aria-label=${`${replayLabel(game)}: ${game.label}`}
  >
    ${text}
  </button>`;
}

/** @param games when the rows are games: a last column with each row's replay button and game */
function tableTemplate(data: AnswerData, games: GameRef[] | null = null): TemplateResult {
  const numeric = data.columns.map((_, i) => isNumericColumn(data.rows, i));
  const cls = (i: number) => (numeric[i] ? "num" : "");
  return html`<div class="table-wrap" tabindex="0" role="region" aria-label="Dados">
    <table class="data-table">
      <thead>
        <tr>
          ${data.columns.map((c, i) => html`<th class=${cls(i)} scope="col">${columnLabel(c)}</th>`)}
          ${games ? html`<th scope="col">Replay</th>` : nothing}
        </tr>
      </thead>
      <tbody>
        ${data.rows.map(
          (row, r) =>
            html`<tr>
              ${data.columns.map((_, i) => html`<td class=${cls(i)}>${formatCell(row[i])}</td>`)}
              ${
                games?.[r]
                  ? html`<td class="replay-cell">
                      <span
                        >${replayButton(games[r], r, true)}<span class="replay-game"
                          >${games[r].label}</span
                        ></span
                      >
                    </td>`
                  : nothing
              }
            </tr>`,
        )}
      </tbody>
    </table>
  </div>`;
}

/** "TitaN — INTZ x RED Canids · CBLOL 2023" as the name and what it is about; null without a dash. */
function splitLabel(label: string): { name: string; detail: string } | null {
  const [, name, detail] = /^(.+?)\s+[—–]\s+(.+)$/.exec(label) ?? [];
  return name && detail ? { name, detail } : null;
}

/** A name longer than this does not fit a card of the grid on one line, beside its value. */
const LONG_LABEL = 24;

/**
 * A list answer: the name on the left and its number on the right. Short names sit side by side;
 * when any is long or has a detail (a game, a tournament), each item takes the whole width.
 */
function itemsTemplate(items: AnswerItem[]): TemplateResult {
  const wide = items.some((item) => item.label.length > LONG_LABEL || splitLabel(item.label));
  return html`<ol class=${wide ? "answer-list wide" : "answer-list"}>
    ${items.map((item) => {
      const parts = splitLabel(item.label);
      return html`<li>
        <span class="answer-label"
          >${
            parts
              ? html`${parts.name} <span class="answer-detail">${parts.detail}</span>`
              : item.label
          }</span
        >${item.value ? html`<span class="answer-value">${item.value}</span>` : nothing}
      </li>`;
    })}
  </ol>`;
}

function listBlock(title: string, lines: string[], cls: string): TemplateResult | typeof nothing {
  if (lines.length === 0) return nothing;
  return html`<section class="result-block">
    <h3 class="result-sub">${title}</h3>
    <ul class=${cls}>
      ${lines.map((line) => html`<li>${line}</li>`)}
    </ul>
  </section>`;
}

/**
 * The answer first (a text, or a sentence and a list), then what was assumed, what limits cut and
 * the rows.
 */
const CHART_NAMES: Record<string, string> = {
  bar: "barras",
  line: "linha",
  pie: "pizza",
  scatter: "dispersão",
};

/**
 * "Gráfico" and "Dados" as tabs (the APG tabs pattern: arrows, Home and End move between them).
 * The chart element draws the rows; the table is the same rows as text.
 */
function chartAndData(
  question: string,
  chart: ResolvedChart,
  data: AnswerData,
  games: GameRef[] | null,
): TemplateResult {
  // The question titles the image (CzChart.exportPng draws it as text on a canvas).
  const onDownload = (event: Event) => {
    const panel = (event.currentTarget as Element).closest('[role="tabpanel"]');
    void panel?.querySelector<CzChart>("cz-chart")?.exportPng(question);
  };
  const select = (root: Element, which: string, focus: boolean) => {
    for (const tab of root.querySelectorAll<HTMLButtonElement>('[role="tab"]')) {
      const on = tab.dataset.tab === which;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on && focus) tab.focus();
    }
    for (const panel of root.querySelectorAll<HTMLElement>('[role="tabpanel"]')) {
      panel.hidden = panel.dataset.tab !== which;
    }
  };
  const onClick = (event: Event) => {
    const tab = (event.target as Element).closest<HTMLElement>('[role="tab"]');
    const root = (event.currentTarget as Element).closest(".result-tabs");
    if (tab?.dataset.tab && root) select(root, tab.dataset.tab, false);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const root = (event.currentTarget as Element).closest(".result-tabs");
    const keys: Record<string, string> = {
      ArrowLeft: "toggle",
      ArrowRight: "toggle",
      Home: "chart",
      End: "data",
    };
    const action = keys[event.key];
    if (!action || !root) return;
    event.preventDefault();
    const current = root.querySelector<HTMLElement>('[aria-selected="true"]')?.dataset.tab;
    select(root, action === "toggle" ? (current === "chart" ? "data" : "chart") : action, true);
  };
  return html`<section class="result-block result-tabs">
    <div class="tabs" role="tablist" aria-label="Ver como" @click=${onClick} @keydown=${onKey}>
      <button
        role="tab"
        type="button"
        id="tab-chart"
        data-tab="chart"
        aria-controls="panel-chart"
        aria-selected="true"
        tabindex="0"
      >
        Gráfico de ${CHART_NAMES[chart.type] ?? "dados"}
      </button>
      <button
        role="tab"
        type="button"
        id="tab-data"
        data-tab="data"
        aria-controls="panel-data"
        aria-selected="false"
        tabindex="-1"
      >
        Dados (${data.rows.length})
      </button>
    </div>
    <div role="tabpanel" id="panel-chart" data-tab="chart" aria-labelledby="tab-chart">
      <div class="chart-actions">
        <button class="btn-ghost" type="button" data-download @click=${onDownload}>
          Baixar imagem
        </button>
      </div>
      <cz-chart .chart=${chart}></cz-chart>
    </div>
    <div role="tabpanel" id="panel-data" data-tab="data" aria-labelledby="tab-data" hidden>
      ${tableTemplate(data, games)}
    </div>
  </section>`;
}

/** The rows without the column of game ids: the replay buttons stand for it. */
function withoutGameColumn(data: AnswerData | null, column: string | undefined): AnswerData | null {
  if (data === null || column === undefined) return data;
  const at = data.columns.indexOf(column);
  if (at < 0) return data;
  return {
    columns: data.columns.filter((_, i) => i !== at),
    rows: data.rows.map((row) => row.filter((_, i) => i !== at)),
  };
}

/** @param saved the answer comes from this browser's history, not from the API just now */
export function renderAnswer(question: string, response: AskResponse, saved = false): HTMLElement {
  const games = response.games;
  const data = withoutGameColumn(response.data, games?.column);
  const hasRows = data !== null && data.columns.length > 0 && data.rows.length > 0;
  const chart = hasRows ? resolveChart(response.chart, data) : null;
  // One game (a play, or several rows of the same game): one button under the answer. Several
  // games: a button on each row of the table.
  const single = games !== null && new Set(games.rows.map((g) => g.id)).size === 1;
  const rowGames = games !== null && !single ? games.rows : null;
  const first = games?.rows[0];
  return toElement(
    html`<article class="result" aria-live="polite">
      <div class="result-head">
        <h2 class="result-label">Resposta</h2>
      </div>
      <p class="result-question">${question}</p>
      ${
        saved
          ? html`<p class="result-saved">
              Resposta guardada neste navegador. Pergunte de novo para atualizar.
            </p>`
          : nothing
      }
      <p class="result-answer">${response.answer}</p>
      ${
        single && first
          ? html`<p class="replay-open">
              ${replayButton(games.rows.length === 1 ? first : { ...first, t: null }, 0, false)}
              <span class="replay-game">${first.label}</span>
            </p>`
          : nothing
      }
      ${response.items.length > 0 && chart === null ? itemsTemplate(response.items) : nothing}
      ${listBlock("Suposições", response.assumptions, "assumptions")}
      ${listBlock("Observações", response.notes, "result-notes")}
      ${
        chart && data
          ? chartAndData(question, chart, data, rowGames)
          : hasRows
            ? html`<section class="result-block result-data">
                <h3 class="result-sub">Dados (${data.rows.length})</h3>
                ${tableTemplate(data, rowGames)}
              </section>`
            : nothing
      }
    </article>`,
  );
}

const ERROR_TITLES: Record<string, string> = {
  RATE_LIMITED: "Muitas perguntas seguidas",
  DAILY_LIMIT: "Limite diário atingido",
  NO_VALID_SQL: "Não consegui responder",
  BUSY: "Servidor ocupado",
  UNAVAILABLE: "Indisponível",
  TIMEOUT: "Demorou demais",
  NETWORK: "Sem conexão",
  BAD_RESPONSE: "Resposta inesperada",
  INVALID_QUESTION: "Pergunta inválida",
};

export function renderError(error: AskError): HTMLElement {
  const waits = error.retryAfterSeconds !== undefined;
  return toElement(
    html`<article class="result result-state result-error ${waits ? "waits" : ""}" role="alert">
      <h2 class="result-title">${ERROR_TITLES[error.code] ?? "Algo deu errado"}</h2>
      <p class="result-answer">${error.message}</p>
      ${
        waits
          ? html`<p class="result-wait">
              Tente de novo em <span class="timer">${formatWait(error.retryAfterSeconds!)}</span>
            </p>`
          : nothing
      }
    </article>`,
  );
}

/** While the question runs, with the time so far. */
const LOADING: Record<"waking" | "asking" | "replay", { title: string; hint: string }> = {
  waking: {
    title: "Acordando o servidor",
    hint: "O servidor gratuito dorme quando ninguém usa (até 1 min).",
  },
  asking: { title: "Procurando a resposta", hint: "Costuma levar uns 10 s." },
  replay: { title: "Carregando o jogo", hint: "Costuma levar uns segundos." },
};

/** While the question (or a replay) loads, with the time so far. */
export function renderLoading(
  question: string,
  phase: "waking" | "asking" | "replay",
): HTMLElement {
  return toElement(
    html`<article class="result result-state result-loading" aria-busy="true">
      <div class="ring" aria-hidden="true"></div>
      <h2 class="result-title">${LOADING[phase].title}</h2>
      <p class="result-question">${question}</p>
      <p class="timer" data-elapsed aria-hidden="true">0 s</p>
      <p class="result-hint">${LOADING[phase].hint}</p>
    </article>`,
  );
}

/** Decorative: the words beside it say what the button does. */
function controlIcon(name: ControlName): TemplateResult {
  const { box, d } = CONTROL[name];
  return html`<svg
    viewBox="0 0 ${box} ${box}"
    width="16"
    height="16"
    aria-hidden="true"
    focusable="false"
  >
    ${svg`<path fill="currentColor" d=${d}></path>`}
  </svg>`;
}

/**
 * The replay's screen before the replay: the way back where the replay has it, and `content` (the
 * wait, or why the game did not open).
 */
export function renderReplayWait(content: HTMLElement): HTMLElement {
  content.classList.add("replay-wait");
  return toElement(
    html`<div>
      <button class="replay-back-link" type="button" data-back>
        ${controlIcon("back")} Voltar à resposta
      </button>
      ${content}
    </div>`,
  );
}

/** The questions this browser asked, as cards like the examples (their text is the visitor's). */
export function renderHistory(
  list: HTMLElement,
  saved: Pick<SavedAnswer, "question">[],
  disabled: boolean,
): void {
  render(
    html`${saved.map(
      (s, i) =>
        html`<li>
          <button class="example" type="button" data-history=${i} ?disabled=${disabled}>
            <span class="example-text">${s.question}</span>
          </button>
        </li>`,
    )}`,
    list,
  );
}
