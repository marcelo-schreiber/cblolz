// What happens to a question: the wait for a sleeping server, the call, and the answer or the error
// it leaves in its conversation. No markup: App.vue draws it.
import { useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { computed, onMounted, ref, shallowReactive, shallowRef, watch } from "vue";
import { ask, fetchShared, type AskError, type ServerStatus } from "../api";
import { MAX_QUESTION_LENGTH } from "../config";
import {
  clearHistory,
  loadHistory,
  MAX_SAVED,
  newId,
  saveConversation,
  type Conversation,
  type Turn,
} from "../history";
import { locale, t } from "../i18n";
import { readAddress } from "../links";
import { useServer } from "../server";
import { EXAMPLES } from "./examples";
import { readyAnswer } from "./ready";
import { resultOf, usePlaces, type Place, type Target } from "./use-places";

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

/** Where an answer on screen came from: only "api" was asked just now. */
export type Source =
  | { is: "api" }
  /** This browser's history. */
  | { is: "browser" }
  /** An example's, made ahead. */
  | { is: "ready"; date: string }
  /** Someone's link. */
  | { is: "shared"; id: string };

/** `key`: tells it from every other answer the page shows. */
export type ShownTurn = Turn & { from: Source; key: number };

/** What comes after the last answer: a question under way, or one that failed. */
export type Tail =
  | { is: "loading"; question: string; phase: "waking" | "asking" | "shared" }
  | { is: "error"; question: string; error: AskError };

/** A conversation as the page shows it: every question with its answer, oldest first. */
export interface Talk {
  turns: ShownTurn[];
  tail: Tail | null;
}

/** A conversation on the visitor's list, by its first question. */
export interface Asked {
  id: string;
  question: string;
  /** How many questions it has. */
  count: number;
}

const DELAYS: Record<ServerStatus, number> = {
  ready: 0,
  starting: 2_000,
  offline: 5_000,
  unavailable: 10_000,
};

let shown = 0;
const show = ({ question, typed, response }: Turn, from: Source): ShownTurn => ({
  question,
  typed,
  response,
  from,
  key: shown++,
});

export function useAsking(options: PageOptions) {
  const { wakeTimeoutMs = 120_000, backgroundPollMs = 180_000, refreshMs = 60_000 } = options;

  /** The text in the box at the start, with what was typed before the page's code arrived. */
  const question = ref(typedAlready());
  /** The question being asked, if any, by its conversation. */
  const asking = shallowRef<Asked | null>(null);
  const saved = shallowRef<Conversation[]>([]);
  const places = usePlaces(linked);
  const { place } = places;
  /**
   * Every conversation seen since the page opened (by resultOf). A question still running when the
   * visitor leaves gets its answer here, without taking the screen.
   */
  const talks = shallowReactive(new Map<string, Talk>());
  /** The one on screen; null at the start. */
  const talk = computed(() => talks.get(resultOf(place.value)) ?? null);
  const busy = computed(() => asking.value !== null);

  /** The text in the box under a conversation, each with its own. */
  const drafts = shallowReactive(new Map<string, string>());
  const more = computed({
    get: () => drafts.get(resultOf(place.value)) ?? "",
    set: (text) => void drafts.set(resultOf(place.value), text),
  });

  /** The visitor's own conversations, with one whose first question is still running. */
  const asked = computed<Asked[]>(() => {
    const list = saved.value.map(({ id, turns }) => ({
      id,
      question: turns[0]!.question,
      count: turns.length,
    }));
    const now = asking.value;
    if (now === null || list.some(({ id }) => id === now.id)) return list;
    return [now, ...list].slice(0, MAX_SAVED);
  });

  watch(place, (now) => {
    const key = resultOf(now);
    if (key !== "" && !talks.has(key)) void restore(now, key);
  });

  /** After a reload: what this browser saved, or an example's answer. Nothing is asked again. */
  async function restore({ id, question: first, shared }: Place, key: string) {
    if (shared !== null) return openShared(shared, key);
    if (first === null) return;
    const kept = saved.value.find((s) => s.id === id);
    if (kept) return openSaved(kept, key);
    const ready = await readyTurn(first);
    if (ready) {
      if (!talks.has(key)) talks.set(key, { turns: [ready], tail: null });
      return;
    }
    const same = saved.value.find(({ turns }) => turns[0]!.question === first);
    if (same) openSaved(same, key);
    // Its answer is gone: the question waits in the box.
    else question.value ||= first;
  }

  const openSaved = ({ turns }: Conversation, key: string) =>
    void talks.set(key, { turns: turns.map((turn) => show(turn, { is: "browser" })), tail: null });

  /** An example with its answer, made ahead. */
  async function readyTurn(question: string): Promise<ShownTurn | null> {
    const ready = await readyAnswer(question);
    if (!ready) return null;
    const { date, response } = ready;
    return show({ question, typed: null, response }, { is: "ready", date });
  }

  async function openShared(id: string, key: string) {
    talks.set(key, { turns: [], tail: { is: "loading", question: "", phase: "shared" } });
    const outcome = await fetchShared(id, { ...options, baseUrl: options.feedbackUrl ?? "" });
    if (outcome.ok) {
      talks.set(key, { turns: [show(outcome.shared, { is: "shared", id })], tail: null });
      return;
    }
    // Its wait is not the questions' own.
    const { retryAfterSeconds: _, ...error } = outcome.error;
    talks.set(key, { turns: [], tail: { is: "error", question: "", error } });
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

  /** The text can be asked now: the box says what is wrong with it. */
  const askable = (text: string) =>
    !busy.value && cooldown.value === 0 && text !== "" && text.length <= MAX_QUESTION_LENGTH;

  /** Asks what is in the box at the start, in a conversation of its own. */
  async function submit() {
    const text = question.value.trim();
    if (!askable(text)) return;
    question.value = "";
    await run(start([], text), text);
  }

  /** Asks more in the conversation on screen. */
  async function follow() {
    const text = more.value.trim();
    if (!askable(text) || talk.value === null) return;
    const { turns } = talk.value;
    more.value = "";
    // An example's or someone else's goes on in a copy of the visitor's own.
    await run(place.value.id ?? start(turns, turns[0]?.question ?? text), text);
  }

  /** Opens a new conversation and gives its id. */
  function start(turns: ShownTurn[], first: string): string {
    const id = newId();
    talks.set(id, { turns, tail: null });
    places.go({ id, question: first });
    return id;
  }

  /** One question at a time: the conversation it belongs to does not change while it runs. */
  async function run(id: string, text: string) {
    const { turns } = talks.get(id)!;
    const before = cleared;
    const wait = (phase: "waking" | "asking") =>
      talks.set(id, { turns, tail: { is: "loading", question: text, phase } });
    asking.value = { id, question: turns[0]?.question ?? text, count: turns.length + 1 };
    wait("asking");
    // The answer may bring a chart: its code arrives while the question runs.
    void import("../chart/AnswerChart.vue").catch(() => {});
    try {
      if (!(await awake(() => wait("waking")))) {
        const message = t("error.asleep");
        fail(id, text, { kind: "network", code: "NETWORK", message });
        return;
      }
      wait("asking");
      const outcome = await ask(text, options, turns);
      if (!outcome.ok) {
        fail(id, text, outcome.error);
        return;
      }
      const { question, response } = outcome;
      const turn = { question, typed: question === text ? null : text, response };
      const all = [...turns, show(turn, { is: "api" })];
      // The history cleared meanwhile stays cleared: the answer only shows.
      if (cleared === before) keep(id, all);
      else talks.set(id, { turns: all, tail: null });
    } finally {
      asking.value = null;
    }
  }

  /** Shows a conversation with its new answer, and saves it. */
  function keep(id: string, turns: ShownTurn[]) {
    talks.set(id, { turns, tail: null });
    saved.value = saveConversation({
      id,
      turns: turns.map(({ question, typed, response }) => ({ question, typed, response })),
    });
  }

  /**
   * True once the server is ready. A worker that failed to start is retried by the next question,
   * so only a server that is asleep or still starting is worth waiting for.
   */
  async function awake(waking: () => void): Promise<boolean> {
    server.expire();
    if (["ready", "unavailable"].includes(server.status.value)) return true;
    waking();
    return server.waitForReady(wakeTimeoutMs);
  }

  function fail(id: string, text: string, error: AskError) {
    talks.set(id, { ...talks.get(id)!, tail: { is: "error", question: text, error } });
    // To try it again, unless something else is being written.
    if (!drafts.get(id)) drafts.set(id, text);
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

  /** Shows a conversation again, as it was left: it costs nothing. */
  function open(id: string) {
    const kept = saved.value.find((s) => s.id === id);
    if (kept && !talks.has(id)) openSaved(kept, id);
    const first = asked.value.find((a) => a.id === id)?.question;
    if (first !== undefined) places.go({ id, question: first });
  }

  /**
   * Shows an example's ready answer: on its own from the start, or next in the conversation on screen.
   * Without one, the question is asked. True when the conversation on screen got a ready answer.
   */
  async function example(text: string): Promise<boolean> {
    const ready = await readyTurn(text);
    const now = talk.value;
    if (now === null) {
      const key = resultOf({ id: null, question: text, shared: null });
      if (ready && !talks.has(key)) talks.set(key, { turns: [ready], tail: null });
      if (ready) places.go({ question: text });
      else {
        question.value = text;
        await submit();
      }
    } else if (ready) {
      keep(place.value.id ?? start(now.turns, now.turns[0]!.question), [...now.turns, ready]);
      return true;
    } else {
      more.value = text;
      await follow();
    }
    return false;
  }

  /** How many times the history was cleared since the page opened. */
  let cleared = 0;
  function forget() {
    cleared++;
    clearHistory();
    saved.value = [];
  }

  onMounted(() => {
    saved.value = loadHistory();
    // A shared link (?q=...) fills the box but never asks by itself: each question spends the budget.
    if (resultOf(place.value) === "") question.value = readAddress().question ?? question.value;
    // The first request wakes Render up while the visitor is still typing.
    void server.poll(backgroundPollMs);
    refresher.resume();
  });

  return {
    question,
    more,
    talk,
    places,
    status: server.shown,
    busy,
    asking,
    cooldown,
    asked,
    submit,
    follow,
    open,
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
 * Where a link leads: a replay, a shared answer, a conversation this browser had or an example, which
 * cost nothing. Any other question only fills the box: each one asked spends the budget.
 */
function linked(): Target | null {
  const { question, shared, game } = readAddress();
  if (game) return { game };
  if (shared) return { shared };
  if (question === null) return null;
  const kept = loadHistory().find(({ turns }) => turns[0]!.question === question);
  if (kept) return { id: kept.id, question };
  return EXAMPLES[locale.value].some(([, example]) => example === question) ? { question } : null;
}
