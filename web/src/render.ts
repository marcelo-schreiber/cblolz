/**
 * The result area. Everything the API returns (the answer, the rows, the assumptions) was written by
 * an LLM and may hold anything, so it only ever reaches the page as text: lit-html escapes every
 * interpolated value (it sets text, never HTML), and nothing here uses unsafeHTML.
 */
import { html, nothing, render, type TemplateResult } from "lit";
import type { AnswerData, AnswerItem, AskError, AskResponse } from "./api";
import "./chart/chart-element";
import { resolveChart, type ResolvedChart } from "./chart/resolve";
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

function tableTemplate(data: AnswerData): TemplateResult {
  const numeric = data.columns.map((_, i) => isNumericColumn(data.rows, i));
  const cls = (i: number) => (numeric[i] ? "num" : "");
  return html`<div class="table-wrap" tabindex="0" role="region" aria-label="Dados">
    <table class="data-table">
      <thead>
        <tr>
          ${data.columns.map((c, i) => html`<th class=${cls(i)} scope="col">${columnLabel(c)}</th>`)}
        </tr>
      </thead>
      <tbody>
        ${data.rows.map(
          (row) =>
            html`<tr>
              ${data.columns.map((_, i) => html`<td class=${cls(i)}>${formatCell(row[i])}</td>`)}
            </tr>`,
        )}
      </tbody>
    </table>
  </div>`;
}

export function renderTable(data: AnswerData): HTMLElement {
  return toElement(tableTemplate(data));
}

/** A list answer: one line per item, the name on the left and its number on the right. */
function itemsTemplate(items: AnswerItem[]): TemplateResult {
  return html`<ol class="answer-list">
    ${items.map(
      (item) =>
        html`<li>
          <span class="answer-label">${item.label}</span>${
            item.value ? html`<span class="answer-value">${item.value}</span>` : nothing
          }
        </li>`,
    )}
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
 * the rows. "Nova pergunta" goes back to the box (app.ts listens for [data-new-question]).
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
function chartAndData(chart: ResolvedChart, data: AnswerData): TemplateResult {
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
      <cz-chart .chart=${chart}></cz-chart>
    </div>
    <div role="tabpanel" id="panel-data" data-tab="data" aria-labelledby="tab-data" hidden>
      ${tableTemplate(data)}
    </div>
  </section>`;
}

export function renderAnswer(question: string, response: AskResponse): HTMLElement {
  const data = response.data;
  const hasRows = data !== null && data.columns.length > 0 && data.rows.length > 0;
  const chart = hasRows ? resolveChart(response.chart, data) : null;
  return toElement(
    html`<article class="result" aria-live="polite">
      <div class="result-head">
        <h2 class="result-label">Resposta</h2>
        <button class="btn-ghost" type="button" data-new-question>Nova pergunta</button>
      </div>
      <p class="result-question">${question}</p>
      <p class="result-answer">${response.answer}</p>
      ${response.items.length > 0 && chart === null ? itemsTemplate(response.items) : nothing}
      ${listBlock("Suposições", response.assumptions, "assumptions")}
      ${listBlock("Observações", response.notes, "result-notes")}
      ${
        chart && data
          ? chartAndData(chart, data)
          : hasRows
            ? html`<section class="result-block result-data">
                <h3 class="result-sub">Dados (${data.rows.length})</h3>
                ${tableTemplate(data)}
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
export function renderLoading(question: string, phase: "waking" | "asking"): HTMLElement {
  return toElement(
    html`<article class="result result-state result-loading" aria-busy="true">
      <div class="ring" aria-hidden="true"></div>
      <h2 class="result-title">
        ${phase === "waking" ? "Acordando o servidor" : "Procurando a resposta"}
      </h2>
      <p class="result-question">${question}</p>
      <p class="timer" data-elapsed aria-hidden="true">0 s</p>
      <p class="result-hint">
        ${phase === "waking" ? "O servidor gratuito dorme quando ninguém usa (até 1 min)." : "Costuma levar uns 10 s."}
      </p>
    </article>`,
  );
}
