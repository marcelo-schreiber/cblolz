/**
 * The page's behaviour: the server's status (Render's free plan sleeps, and its worker can be
 * restarting), the question form, the waits the API asks for, and the result area.
 */
import type { AskResponse, GameRef } from "./answer";
import { ask, fetchReplay, type AskError, type ServerStatus } from "./api";
import { MAX_QUESTION_LENGTH } from "./config";
import { renderFeedback, sendFeedback } from "./feedback";
import { formatWait } from "./format";
import { clearHistory, loadHistory, MAX_SAVED, saveAnswer, type SavedAnswer } from "./history";
import {
  renderAnswer,
  renderError,
  renderHistory,
  renderLoading,
  renderReplayWait,
} from "./render";
import { parseReplay } from "./replay/parse";
import { badgeFor, createServerMonitor, type ShownStatus } from "./server";

export interface AppOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  /** Between status checks, by the last status seen. */
  pollDelayMs?: Partial<Record<ServerStatus, number>>;
  /** How long a question waits for a sleeping server before giving up. */
  wakeTimeoutMs?: number;
  /** How long the page keeps checking a server that is not ready, with no question waiting. */
  backgroundPollMs?: number;
  /**
   * How often a visible page checks the status again, and how old a "ready" may be before a
   * question checks again first: Render's free plan sleeps after 15 min without requests.
   */
  refreshMs?: number;
  /** A status check slower than this means the server is waking up. */
  slowCheckMs?: number;
  /** Where "right/wrong" on an answer goes (the feedback Worker); without it, no such buttons. */
  feedbackUrl?: string;
}

export interface App {
  submit(question: string): Promise<void>;
  status(): ShownStatus;
  /** Stops timers (tests). */
  stop(): void;
}

const STATUS_LABELS: Record<ShownStatus, string> = {
  checking: "Conectando",
  ready: "Pronto",
  starting: "Acordando",
  offline: "Sem conexão",
  unavailable: "Indisponível",
};

const DEFAULT_DELAYS: Record<ServerStatus, number> = {
  ready: 0,
  starting: 2_000,
  offline: 5_000,
  unavailable: 10_000,
};

function byId<T extends HTMLElement>(root: ParentNode, id: string): T {
  const element = root.querySelector<T>(`#${id}`);
  if (!element) {
    throw new Error(`Missing #${id}`);
  }
  return element;
}

/** What the ask button says and whether it works: a pure function of the question's state. */
export function buttonFor(
  busy: boolean,
  cooldownLeftSeconds: number,
): {
  disabled: boolean;
  label: string;
} {
  if (busy) return { disabled: true, label: "Perguntando…" };
  if (cooldownLeftSeconds > 0) {
    return { disabled: true, label: `Aguarde ${formatWait(cooldownLeftSeconds)}` };
  }
  return { disabled: false, label: "Perguntar" };
}

export function start(root: ParentNode, options: AppOptions): App {
  const form = byId<HTMLFormElement>(root, "ask-form");
  const input = byId<HTMLTextAreaElement>(root, "question");
  const button = byId<HTMLButtonElement>(root, "ask-button");
  const counter = byId<HTMLElement>(root, "counter");
  const result = byId<HTMLElement>(root, "result");
  const resultBand = byId<HTMLElement>(root, "result-band");
  const replayScreen = byId<HTMLElement>(root, "replay-screen");
  const page = resultBand.closest<HTMLElement>("main") ?? resultBand;
  const statusBadge = byId<HTMLElement>(root, "server-status");
  const examples = root.querySelectorAll<HTMLButtonElement>("[data-example]");
  const examplesBlock = byId<HTMLElement>(root, "examples");
  const historyBlock = byId<HTMLElement>(root, "history");
  const historyList = byId<HTMLElement>(root, "history-list");
  let saved: SavedAnswer[] = loadHistory();

  const delays = { ...DEFAULT_DELAYS, ...options.pollDelayMs };
  const wakeTimeoutMs = options.wakeTimeoutMs ?? 120_000;
  const backgroundPollMs = options.backgroundPollMs ?? 180_000;
  const refreshMs = options.refreshMs ?? 60_000;
  const slowCheckMs = options.slowCheckMs ?? 3_000;
  const call = { baseUrl: options.baseUrl, ...(options.fetch ? { fetch: options.fetch } : {}) };

  /** The question being asked, and how long the API asked us to wait. */
  let busy = false;
  let asking: string | null = null;
  let cooldownUntil = 0;
  let stopped = false;
  const timers = new Set<ReturnType<typeof setInterval>>();

  const server = createServerMonitor({
    call,
    delays,
    slowCheckMs,
    refreshMs,
    onChange(state) {
      const shown = badgeFor(state);
      statusBadge.dataset.status = shown;
      statusBadge.textContent = STATUS_LABELS[shown];
    },
  });

  /** Checks again now, if nothing is checking already. */
  function refresh() {
    if (!stopped && !server.state().polling && document.visibilityState !== "hidden") {
      void server.poll(backgroundPollMs);
    }
  }

  function updateButton() {
    const state = buttonFor(busy, Math.ceil((cooldownUntil - Date.now()) / 1000));
    button.disabled = state.disabled;
    button.textContent = state.label;
    for (const example of examples) example.disabled = state.disabled;
    // A saved answer costs nothing, so only a question running holds it back.
    showHistory();
  }

  /**
   * The visitor's own questions in place of the examples, once there are any. The one being asked
   * is already on the list, so its answer arrives without moving what is above it.
   */
  function showHistory() {
    const shown =
      asking === null
        ? saved
        : [{ question: asking }, ...saved.filter((s) => s.question !== asking)].slice(0, MAX_SAVED);
    examplesBlock.hidden = shown.length > 0;
    historyBlock.hidden = shown.length === 0;
    renderHistory(historyList, shown, busy);
  }

  function openSaved(entry: SavedAnswer) {
    generation++;
    input.value = entry.question;
    updateCounter();
    const view = renderAnswer(entry.question, entry.response, true);
    current = { response: entry.response, view };
    show(view, true);
  }

  function startCooldown(seconds: number) {
    cooldownUntil = Date.now() + seconds * 1000;
    updateButton();
    const tick = setInterval(() => {
      updateButton();
      if (Date.now() >= cooldownUntil) {
        clearInterval(tick);
        timers.delete(tick);
      }
    }, 1000);
    timers.add(tick);
  }

  function updateCounter() {
    const length = input.value.length;
    counter.textContent = `${length}/${MAX_QUESTION_LENGTH}`;
    counter.classList.toggle("over", length > MAX_QUESTION_LENGTH);
  }

  function show(content: HTMLElement, scroll = false) {
    resultBand.hidden = false;
    // A chart draws itself a moment after it enters the page: the old height holds until then, or
    // the page would be shorter for an instant and the browser would scroll it up.
    result.style.minHeight = `${result.offsetHeight}px`;
    result.replaceChildren(content);
    requestAnimationFrame(() => (result.style.minHeight = ""));
    if (scroll) {
      resultBand.scrollIntoView?.({ behavior: "smooth", block: "start" });
    }
  }

  function showLoading(question: string, phase: "waking" | "asking"): () => void {
    const view = renderLoading(question, phase);
    show(view, true);
    return countSeconds(view);
  }

  /** Keeps the time so far on a loading view, until the returned function is called. */
  function countSeconds(view: HTMLElement): () => void {
    const startedAt = Date.now();
    const elapsed = view.querySelector<HTMLElement>("[data-elapsed]");
    const tick = setInterval(() => {
      if (elapsed) elapsed.textContent = formatWait((Date.now() - startedAt) / 1000);
    }, 1000);
    timers.add(tick);
    return () => {
      clearInterval(tick);
      timers.delete(tick);
    };
  }

  function showError(error: AskError) {
    show(renderError(error));
    if (error.retryAfterSeconds !== undefined) {
      startCooldown(error.retryAfterSeconds);
    }
    if (error.kind === "network" || error.code === "UNAVAILABLE") {
      server.set(error.kind === "network" ? "offline" : "unavailable");
      void server.poll(backgroundPollMs);
    }
  }

  /** The answer on screen, to open its games and to come back to from a replay. */
  let current: { response: AskResponse; view: HTMLElement } | null = null;
  /** Bumped by every new view: a replay that loads after the visitor moved on is dropped. */
  let generation = 0;

  async function openReplay(game: GameRef, index: number) {
    if (!current) return;
    const mine = ++generation;
    // The replay takes the screen on its own (three columns and a map need the whole width), from
    // the click on; the answer waits behind it, as it was.
    backTo = { index, scroll: window.scrollY };
    const loading = renderLoading(game.label, "replay");
    showReplayScreen((screen) => screen.replaceChildren(renderReplayWait(loading)));
    const stopLoading = countSeconds(loading);
    const [outcome, view] = await Promise.all([
      fetchReplay(game.id, call),
      import("./replay/view").catch(() => null),
    ]);
    stopLoading();
    if (stopped || mine !== generation) return;
    const replay = outcome.ok ? parseReplay(outcome.body) : null;
    if (!outcome.ok || replay === null || view === null) {
      const error = outcome.ok
        ? { kind: "network" as const, code: "BAD_RESPONSE", message: "Não consegui abrir o jogo." }
        : outcome.error;
      showReplayScreen((screen) => screen.replaceChildren(renderReplayWait(renderError(error))));
      return;
    }
    showReplayScreen((screen) => {
      closeReplay = view.mountReplay(screen, replay, game);
    });
  }

  /** Stops the replay on screen (its playback and its map) and takes it out of the page. */
  let closeReplay = () => {};

  function clearReplayScreen() {
    closeReplay();
    closeReplay = () => {};
    replayScreen.replaceChildren();
  }

  function showReplayScreen(draw: (screen: HTMLElement) => void) {
    clearReplayScreen();
    page.hidden = true;
    replayScreen.hidden = false;
    draw(replayScreen);
    window.scrollTo?.(0, 0);
    replayScreen.querySelector<HTMLElement>("[data-back]")?.focus({ preventScroll: true });
  }

  /** Which replay button to give focus back to, and where the page was. */
  let backTo = { index: 0, scroll: 0 };

  function backToAnswer() {
    if (!current) return;
    generation++;
    replayScreen.hidden = true;
    clearReplayScreen();
    page.hidden = false;
    window.scrollTo?.(0, backTo.scroll);
    current.view
      .querySelector<HTMLElement>(`[data-replay="${backTo.index}"]`)
      ?.focus({ preventScroll: true });
  }

  async function submit(raw: string) {
    const question = raw.trim();
    if (busy || Date.now() < cooldownUntil) return;
    if (question === "" || question.length > MAX_QUESTION_LENGTH) {
      input.focus();
      show(
        renderError({
          kind: "api",
          code: "INVALID_QUESTION",
          message:
            question === ""
              ? "Escreva uma pergunta."
              : `Use até ${MAX_QUESTION_LENGTH} caracteres.`,
        }),
      );
      return;
    }
    busy = true;
    asking = question;
    generation++;
    current = null;
    updateButton();
    rememberInUrl(question);
    try {
      // A worker that failed to start is retried by the next question, so only a server that is
      // asleep or still starting is worth waiting for.
      if (server.state().status === "ready" && !server.readyIsFresh()) {
        server.set("checking");
      }
      const status = server.state().status;
      if (status === "checking" || status === "starting" || status === "offline") {
        const stopWaking = showLoading(question, "waking");
        const ready = await server.waitForReady(wakeTimeoutMs);
        stopWaking();
        if (!ready) {
          showError({
            kind: "network",
            code: "NETWORK",
            message: "O servidor não acordou a tempo.",
          });
          return;
        }
      }
      const stopAsking = showLoading(question, "asking");
      const outcome = await ask(question, call);
      stopAsking();
      if (stopped) return;
      if (outcome.ok) {
        const view = renderAnswer(question, outcome.response);
        if (options.feedbackUrl !== undefined) {
          const feedbackCall = {
            baseUrl: options.feedbackUrl,
            ...(options.fetch ? { fetch: options.fetch } : {}),
          };
          view.append(
            renderFeedback(question, outcome.response, (payload) =>
              sendFeedback(payload, feedbackCall),
            ),
          );
        }
        current = { response: outcome.response, view };
        saved = saveAnswer(question, outcome.response);
        show(view);
      } else {
        showError(outcome.error);
      }
    } finally {
      busy = false;
      asking = null;
      updateButton();
    }
  }

  function rememberInUrl(question: string) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("q", question);
      window.history.replaceState(null, "", url);
    } catch {
      // Not worth failing a question over.
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void submit(input.value);
  });
  input.addEventListener("input", updateCounter);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  // The answer's replay buttons, and "Voltar à resposta" (render.ts and replay/ReplayScreen.vue
  // draw them).
  const onResultClick = (event: Event) => {
    const target = event.target as Element | null;
    const replay = target?.closest?.<HTMLElement>("[data-replay]");
    const index = Number(replay?.dataset.replay);
    const game = current?.response.games?.rows[index];
    if (replay && game) {
      void openReplay(game, index);
      return;
    }
    if (target?.closest?.("[data-back]")) backToAnswer();
  };
  result.addEventListener("click", onResultClick);
  replayScreen.addEventListener("click", onResultClick);
  historyList.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest?.<HTMLElement>("[data-history]");
    const entry = saved[Number(button?.dataset.history)];
    if (button && entry && !busy) openSaved(entry);
  });
  byId<HTMLButtonElement>(root, "history-clear").addEventListener("click", () => {
    clearHistory();
    saved = [];
    showHistory();
  });
  for (const example of examples) {
    example.addEventListener("click", () => {
      input.value = example.dataset.example ?? example.textContent ?? "";
      updateCounter();
      void submit(input.value);
    });
  }

  // A shared link (?q=...) fills the box but never asks by itself: each question spends the budget.
  const shared = new URLSearchParams(window.location.search).get("q");
  if (shared) {
    input.value = shared.slice(0, MAX_QUESTION_LENGTH);
  }
  server.set("checking");
  updateCounter();
  updateButton();
  // The first request wakes Render up while the visitor is still typing. Then a visible page checks
  // again every refreshMs and when it comes back into view; a hidden one lets the server sleep.
  void server.poll(backgroundPollMs);
  const refresher = setInterval(refresh, refreshMs);
  timers.add(refresher);
  document.addEventListener("visibilitychange", refresh);

  return {
    submit,
    status: () => server.state().status,
    stop() {
      stopped = true;
      server.stop();
      closeReplay();
      document.removeEventListener("visibilitychange", refresh);
      for (const timer of timers) clearInterval(timer);
      timers.clear();
    },
  };
}
