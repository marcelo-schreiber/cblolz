/**
 * The conversations this browser had, whole, kept in localStorage (never sent anywhere): opening one
 * shows its questions and answers again without spending a question. What comes back from storage is
 * checked like an API response (anything could have written it), and the page shows it as text only,
 * as any answer.
 */
import * as v from "valibot";
import { Answer, listOf } from "./answer";
import { MAX_QUESTION_LENGTH } from "./config";

const Question = v.pipe(v.string(), v.maxLength(MAX_QUESTION_LENGTH));

/** A question and its answer: also what a shared link holds. */
export const Turn = v.object({
  /** In full: a follow-up as the API read it. */
  question: Question,
  /** As it was typed ("E em 2023?"), when the API read it as something else. */
  typed: v.fallback(v.nullable(Question), null),
  response: Answer,
});
export type Turn = v.InferOutput<typeof Turn>;

export const ConversationId = v.pipe(v.string(), v.regex(/^[a-z0-9]{1,20}$/));
/** `turns` is never empty. */
const Conversation = v.object({
  id: ConversationId,
  turns: v.pipe(
    listOf(Turn),
    v.check((turns) => turns.length > 0),
  ),
});
export type Conversation = v.InferOutput<typeof Conversation>;

/** Until 2026-12-31 each answer was saved on its own. Its id is the same at every reading. */
const Alone = v.pipe(
  Turn,
  v.transform((turn): Conversation => {
    const hash = [...turn.question].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7);
    return { id: `old${hash.toString(36)}`, turns: [turn] };
  }),
);
const Stored = v.pipe(v.string(), v.parseJson(), listOf(v.union([Conversation, Alone])));

const KEY = "cblolz:history";
/** Conversations kept, newest first (an answer is a few KB, up to ~30 KB with 50 rows). */
export const MAX_SAVED = 12;

/** Not crypto.randomUUID, which a page opened by an IP address (a phone at home) does not have. */
export const newId = (): string =>
  [...crypto.getRandomValues(new Uint32Array(2))].map((n) => n.toString(36)).join("");

/** localStorage, or null where the browser refuses it (private modes, blocked storage). */
function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadHistory(store: Storage | null = storage()): Conversation[] {
  const result = v.safeParse(Stored, store?.getItem(KEY) ?? "[]");
  return result.success ? result.output.slice(0, MAX_SAVED) : [];
}

/** Asked again on its own, a question takes the place of its last answer. */
const replaces = (now: Conversation, before: Conversation): boolean =>
  now.id === before.id ||
  (now.turns.length === 1 &&
    before.turns.length === 1 &&
    now.turns[0]!.question === before.turns[0]!.question);

/** Puts the conversation first and returns the new list. */
export function saveConversation(
  conversation: Conversation,
  store: Storage | null = storage(),
): Conversation[] {
  const list = [
    conversation,
    ...loadHistory(store).filter((before) => !replaces(conversation, before)),
  ].slice(0, MAX_SAVED);
  // A full storage drops the oldest ones until the list fits (or nothing is kept).
  for (let keep = list.length; keep > 0; keep--) {
    try {
      store?.setItem(KEY, JSON.stringify(list.slice(0, keep)));
      return list.slice(0, keep);
    } catch {
      // Over the quota: try with one fewer.
    }
  }
  return loadHistory(store);
}

export function clearHistory(store: Storage | null = storage()): void {
  try {
    store?.removeItem(KEY);
  } catch {
    // Nothing kept, nothing to clear.
  }
}
