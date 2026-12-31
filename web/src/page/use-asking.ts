// What happens to a question: the wait for a sleeping server, the call, and the answer or the error
// it leaves on screen. No markup: App.vue draws it.
import { useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { computed, onMounted, ref, shallowReactive, shallowRef, watch } from "vue";
import type { AskResponse } from "../answer";
import { ask, fetchShared, type AskError, type ServerStatus } from "../api";
import { MAX_QUESTION_LENGTH } from "../config";
import { clearHistory, loadHistory, MAX_SAVED, saveAnswer, type SavedAnswer } from "../history";
import { locale, t } from "../i18n";
import { readAddress } from "../links";
import { useServer } from "../server";
import { MAX_BEFORE, turnOf, type Turn } from "../thread";
import { EXAMPLES } from "./examples";
import { readyAnswer, type ReadyAnswer } from "./ready";
import { renamed, resultOf, usePlaces, type Target } from "./use-places";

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

/** What the result area shows, with the questions it follows (none for a first one). */
export type View = { previous: Turn[] } & (
  | { is: "loading"; question: string; phase: "waking" | "asking" | "shared" }
  | { is: "error"; error: AskError }
  | { is: "answer"; question: string; response: AskResponse; from: Source }
);

/** Where an answer on screen came from: only "api" was asked just now. */
export type Source =
  | { is: "api" }
  /** This browser's history. */
  | { is: "browser" }
  /** An example's, made ahead. */
  | { is: "ready"; date: string }
  /** Someone's link. */
  | { is: "shared"; id: string };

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
  /** The text in the box under an answer, which asks more about it. */
  const more = ref("");
  /** The question being asked, if any. */
  const asking = ref<string | null>(null);
  const saved = shallowRef<SavedAnswer[]>([]);
  const places = usePlaces(linked);
  const { place } = places;
  /**
   * What each question asked or opened led to, and each shared answer (by resultOf). One that is still running when the visitor goes back
   * leaves its answer here, without taking the screen.
   */
  const views = shallowReactive(new Map<string, View>());
  /** What is in the box cannot be asked: said over whatever is on screen, until the next step. */
  const invalid = shallowRef<View | null>(null);
  const view = computed<View | null>(
    () => invalid.value ?? views.get(resultOf(place.value)) ?? null,
  );
  const busy = computed(() => asking.value !== null);

  /** Nothing in the data answers it: what does work is the way on. */
  const refused = computed(() => {
    if (view.value?.is === "error") return view.value.error.code === "NO_VALID_SQL";
    if (view.value?.is !== "answer") return false;
    const { data, items } = view.value.response;
    return data === null && items.length === 0;
  });

  /** What a question under the result follows: only what got an answer. Empty: nothing to follow. */
  const thread = computed<Turn[]>(() => {
    const now = view.value;
    if (now?.is !== "answer" || refused.value) return now?.previous ?? [];
    return [...now.previous, turnOf(now.question, now.response)].slice(-MAX_BEFORE);
  });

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
    const key = resultOf(now);
    if (key === resultOf(before)) return;
    // The same question, now in full: the box may have the next one already.
    if (renamed(now, before)) {
      question.value ||= now.question ?? "";
      return;
    }
    const seen = views.get(key);
    // A follow-up without its answer says little on its own: it waits in the box it came from.
    const partial = seen !== undefined && seen.is !== "answer" && seen.previous.length > 0;
    more.value = partial && seen.is === "error" ? (now.question ?? "") : "";
    question.value = partial
      ? ""
      : (now.question ??
        (seen?.is === "answer" ? seen.question : now.shared ? "" : (readAddress().question ?? "")));
    if (seen?.is === "answer" && now.question !== null && seen.question !== now.question) {
      // Answered while the visitor was elsewhere: its entry still had it as typed.
      question.value = seen.question;
      places.rename(seen.question);
    }
    if (seen) return;
    if (now.shared !== null) void openShared(now.shared, key);
    else if (now.question !== null) void restore(now.question);
  });

  /** After a reload: what this browser saved, or an example's answer. Nothing is asked again. */
  async function restore(text: string) {
    const entry = saved.value.find((s) => s.question === text);
    if (entry) views.set(text, { is: "answer", ...entry, from: { is: "browser" } });
    else {
      const ready = await readyAnswer(text);
      if (ready && !views.has(text)) showReady(text, ready);
    }
  }

  function showReady(text: string, { response, date }: ReadyAnswer) {
    const from = { is: "ready", date } as const;
    views.set(text, { is: "answer", question: text, previous: [], response, from });
  }

  async function openShared(id: string, key: string) {
    views.set(key, { is: "loading", question: "", previous: [], phase: "shared" });
    const outcome = await fetchShared(id, { ...options, baseUrl: options.feedbackUrl ?? "" });
    if (!outcome.ok) {
      // Its wait is not the questions' own.
      const { retryAfterSeconds: _, ...error } = outcome.error;
      views.set(key, { is: "error", previous: [], error });
      return;
    }
    views.set(key, { is: "answer", ...outcome.shared, from: { is: "shared", id } });
    // Asking it again is one click away, unless the visitor is typing already.
    if (resultOf(place.value) === key && question.value === "") {
      question.value = outcome.shared.question;
    }
  }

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

  function fail(question: string, previous: Turn[], error: AskError) {
    views.set(question, { is: "error", previous, error });
    // To try it again, unless something else is being written.
    if (previous.length > 0 && resultOf(place.value) === question) more.value ||= question;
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
  async function awake(question: string, previous: Turn[]): Promise<boolean> {
    server.expire();
    if (["ready", "unavailable"].includes(server.status.value)) return true;
    views.set(question, { is: "loading", question, previous, phase: "waking" });
    return server.waitForReady(wakeTimeoutMs);
  }

  /** Asks what is in the box. False if it cannot be asked as it is written. */
  async function submit(): Promise<boolean> {
    if (busy.value || cooldown.value > 0) return true;
    const text = question.value.trim();
    if (text === "" || text.length > MAX_QUESTION_LENGTH) {
      const message = text === "" ? t("ask.empty") : t("ask.long", { n: MAX_QUESTION_LENGTH });
      const error: AskError = { kind: "api", code: "INVALID_QUESTION", message };
      invalid.value = { is: "error", previous: [], error };
      return false;
    }
    await run(text, []);
    return true;
  }

  /** Asks more about what is on screen. */
  async function follow() {
    const text = more.value.trim();
    if (busy.value || cooldown.value > 0 || text === "") return;
    const now = view.value;
    // Someone's answer opens again from the line of its question.
    if (now?.is === "answer" && !views.has(now.question)) views.set(now.question, now);
    more.value = "";
    await run(text, thread.value);
  }

  async function run(text: string, previous: Turn[]) {
    asking.value = text;
    views.set(text, { is: "loading", question: text, previous, phase: "asking" });
    places.go({ question: text });
    // The answer may bring a chart: its code arrives while the question runs.
    void import("../chart/AnswerChart.vue").catch(() => {});
    try {
      if (!(await awake(text, previous))) {
        const message = t("error.asleep");
        fail(text, previous, { kind: "network", code: "NETWORK", message });
        return;
      }
      views.set(text, { is: "loading", question: text, previous, phase: "asking" });
      const outcome = await ask(text, options, previous);
      if (!outcome.ok) {
        fail(text, previous, outcome.error);
        return;
      }
      const { question, response } = outcome;
      saved.value = saveAnswer({ question, response, previous });
      const answer: View = { is: "answer", question, previous, response, from: { is: "api" } };
      // A follow-up is known by its full question from here on; as typed, only to whoever left.
      views.set(question, answer);
      if (question !== text) {
        views.set(text, answer);
        if (resultOf(place.value) === text) places.rename(question);
      }
    } finally {
      asking.value = null;
    }
  }

  /** Shows an answer again: it costs nothing, so only a question running holds it back. */
  function open(text: string) {
    if (busy.value || !openable(text)) return;
    const entry = saved.value.find((s) => s.question === text);
    question.value = text;
    if (entry) views.set(text, { is: "answer", ...entry, from: { is: "browser" } });
    places.go({ question: text });
  }

  /** Whether its answer is at hand: saved, seen since the page opened, or an example's. */
  const openable = (text: string) =>
    saved.value.some((s) => s.question === text) ||
    views.get(text)?.is === "answer" ||
    isExample(text);

  /** Shows an example's ready answer; without one, the question is asked. */
  async function example(text: string) {
    if (busy.value) return;
    const ready = await readyAnswer(text);
    question.value = text;
    if (!ready) {
      await submit();
      return;
    }
    showReady(text, ready);
    places.go({ question: text });
  }

  function forget() {
    clearHistory();
    saved.value = [];
  }

  onMounted(() => {
    saved.value = loadHistory();
    // A shared link (?q=...) fills the box but never asks by itself: each question spends the budget.
    question.value = readAddress().question ?? question.value;
    // The first request wakes Render up while the visitor is still typing.
    void server.poll(backgroundPollMs);
    refresher.resume();
  });

  return {
    question,
    more,
    view,
    thread,
    refused,
    places,
    status: server.shown,
    busy,
    cooldown,
    asked,
    submit,
    follow,
    open,
    openable,
    example,
    forget,
  };
}

/** Read before Vue takes over the HTML, as that resets the box. Empty while the site is built. */
function typedAlready(): string {
  if (typeof document === "undefined") return "";
  return document.querySelector<HTMLTextAreaElement>("#question")?.value ?? "";
}

/**
 * Where a link leads: a replay, a shared answer or an example, which cost nothing. Any other question
 * only fills the box: each one asked spends the budget.
 */
function linked(): Target | null {
  const { question, shared, game } = readAddress();
  if (game) return { game };
  if (shared) return { shared };
  return question !== null && isExample(question) ? { question } : null;
}

const isExample = (question: string) =>
  EXAMPLES[locale.value].some(([, example]) => example === question);
