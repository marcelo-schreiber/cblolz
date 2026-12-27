// What happens to a question: the wait for a sleeping server, the call, and the answer or the error
// it leaves on screen. No markup: App.vue draws it.
import { useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { computed, onMounted, ref, shallowReactive, shallowRef, watch } from "vue";
import type { AskResponse } from "../answer";
import { ask, type AskError, type ServerStatus } from "../api";
import { MAX_QUESTION_LENGTH } from "../config";
import { clearHistory, loadHistory, MAX_SAVED, saveAnswer, type SavedAnswer } from "../history";
import { useServer } from "../server";
import { usePlaces } from "./use-places";

export interface PageOptions {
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

/** What the result area shows. */
export type View =
  | { is: "loading"; question: string; phase: "waking" | "asking" }
  | { is: "error"; error: AskError }
  /** `saved`: from this browser's history, not from the API just now. */
  | { is: "answer"; question: string; response: AskResponse; saved: boolean };

const DELAYS: Record<ServerStatus, number> = {
  ready: 0,
  starting: 2_000,
  offline: 5_000,
  unavailable: 10_000,
};

export function useAsking(options: PageOptions) {
  const { wakeTimeoutMs = 120_000, backgroundPollMs = 180_000, refreshMs = 60_000 } = options;

  /** The text in the box, with what was typed before the page's code arrived. */
  const question = ref(typedAlready());
  /** The question being asked, if any. */
  const asking = ref<string | null>(null);
  const saved = shallowRef<SavedAnswer[]>([]);
  const places = usePlaces();
  const { place } = places;
  /**
   * What each question asked or opened led to. One that is still running when the visitor goes back
   * leaves its answer here, without taking the screen.
   */
  const views = shallowReactive(new Map<string, View>());
  /** What is in the box cannot be asked: said over whatever is on screen, until the next step. */
  const invalid = shallowRef<View | null>(null);
  const view = computed<View | null>(
    () => invalid.value ?? views.get(place.value.question ?? "") ?? null,
  );
  const busy = computed(() => asking.value !== null);

  /**
   * The visitor's own questions. The one being asked is already on the list, so its answer arrives
   * without moving what is above it.
   */
  const asked = computed(() => {
    const questions = saved.value.map((s) => s.question);
    if (asking.value === null) return questions;
    return [asking.value, ...questions.filter((q) => q !== asking.value)].slice(0, MAX_SAVED);
  });

  watch(place, (now, before) => {
    invalid.value = null;
    if (now.question === before.question) return;
    question.value = now.question ?? sharedQuestion();
    // After a reload, what this browser saved is all there is.
    const entry = saved.value.find((s) => s.question === now.question);
    if (entry && !views.has(entry.question)) {
      views.set(entry.question, { is: "answer", ...entry, saved: true });
    }
  });

  /* ---------- the server ---------- */

  const server = useServer({
    call: options,
    delays: { ...DELAYS, ...options.pollDelayMs },
    slowCheckMs: options.slowCheckMs ?? 3_000,
    refreshMs,
  });
  // A visible page checks again every refreshMs and when it comes back into view; a hidden one lets
  // the server sleep.
  const visibility = useDocumentVisibility();
  const refresh = () => {
    if (visibility.value !== "hidden" && !server.polling.value) void server.poll(backgroundPollMs);
  };
  watch(visibility, refresh);
  const refresher = useIntervalFn(refresh, refreshMs, { immediate: false });

  /* ---------- the wait the API asks for ---------- */

  /** Seconds until another question may be asked. */
  const cooldown = ref(0);
  let cooldownUntil = 0;
  const countdown = useIntervalFn(count, 1000, { immediate: false });
  function count() {
    cooldown.value = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
    if (cooldown.value === 0) countdown.pause();
  }

  /* ---------- asking ---------- */

  function fail(question: string, error: AskError) {
    views.set(question, { is: "error", error });
    if (error.retryAfterSeconds !== undefined) {
      cooldownUntil = Date.now() + error.retryAfterSeconds * 1000;
      countdown.resume();
      count();
    }
    if (error.kind === "network" || error.code === "UNAVAILABLE") {
      server.status.value = error.kind === "network" ? "offline" : "unavailable";
      void server.poll(backgroundPollMs);
    }
  }

  /**
   * True once the server is ready. A worker that failed to start is retried by the next question,
   * so only a server that is asleep or still starting is worth waiting for.
   */
  async function awake(question: string): Promise<boolean> {
    server.expire();
    if (["ready", "unavailable"].includes(server.status.value)) return true;
    views.set(question, { is: "loading", question, phase: "waking" });
    return server.waitForReady(wakeTimeoutMs);
  }

  /** Asks what is in the box. False if it cannot be asked as it is written. */
  async function submit(): Promise<boolean> {
    if (busy.value || cooldown.value > 0) return true;
    const text = question.value.trim();
    if (text === "" || text.length > MAX_QUESTION_LENGTH) {
      const message =
        text === "" ? "Escreva uma pergunta." : `Use até ${MAX_QUESTION_LENGTH} caracteres.`;
      invalid.value = { is: "error", error: { kind: "api", code: "INVALID_QUESTION", message } };
      return false;
    }
    asking.value = text;
    views.set(text, { is: "loading", question: text, phase: "asking" });
    places.go(text);
    // The answer may bring a chart: its code arrives while the question runs.
    void import("../chart/AnswerChart.vue").catch(() => {});
    try {
      if (!(await awake(text))) {
        const message = "O servidor não acordou a tempo.";
        fail(text, { kind: "network", code: "NETWORK", message });
        return true;
      }
      views.set(text, { is: "loading", question: text, phase: "asking" });
      const outcome = await ask(text, options);
      if (outcome.ok) {
        saved.value = saveAnswer(text, outcome.response);
        const { response } = outcome;
        views.set(text, { is: "answer", question: text, response, saved: false });
      } else fail(text, outcome.error);
    } finally {
      asking.value = null;
    }
    return true;
  }

  /** Shows a saved answer again: it costs nothing, so only a question running holds it back. */
  function open(text: string) {
    const entry = saved.value.find((s) => s.question === text);
    if (!entry || busy.value) return;
    question.value = text;
    views.set(text, { is: "answer", ...entry, saved: true });
    places.go(text);
  }

  function forget() {
    clearHistory();
    saved.value = [];
  }

  onMounted(() => {
    saved.value = loadHistory();
    // A shared link (?q=...) fills the box but never asks by itself: each question spends the budget.
    question.value = sharedQuestion() || question.value;
    // The first request wakes Render up while the visitor is still typing.
    void server.poll(backgroundPollMs);
    refresher.resume();
  });

  return {
    question,
    view,
    places,
    status: server.shown,
    busy,
    cooldown,
    asked,
    submit,
    open,
    forget,
  };
}

/** Read before Vue takes over the HTML, as that resets the box. Empty while the site is built. */
function typedAlready(): string {
  if (typeof document === "undefined") return "";
  return document.querySelector<HTMLTextAreaElement>("#question")?.value ?? "";
}

/** The question of a shared link. */
function sharedQuestion(): string {
  const shared = new URLSearchParams(window.location.search).get("q") ?? "";
  return shared.slice(0, MAX_QUESTION_LENGTH);
}
