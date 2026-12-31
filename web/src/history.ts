/**
 * The questions this browser asked, with their answers, kept in localStorage (never sent
 * anywhere): opening one shows its answer again without spending a question. What comes back from
 * storage is checked like an API response (anything could have written it), and the page shows it
 * as text only, as any answer.
 */
import * as v from "valibot";
import { Answer, listOf } from "./answer";
import { MAX_QUESTION_LENGTH } from "./config";
import { Turn } from "./thread";

/** A question and its answer: also what a shared link holds. */
export const Saved = v.object({
  question: v.pipe(v.string(), v.maxLength(MAX_QUESTION_LENGTH)),
  response: Answer,
  /** The questions it followed, oldest first; none in what was saved before there were any. */
  previous: v.fallback(listOf(Turn), []),
});
const Stored = v.pipe(v.string(), v.parseJson(), listOf(Saved));

export type SavedAnswer = v.InferOutput<typeof Saved>;

const KEY = "cblolz:history";
/** Answers kept, newest first (each is a few KB to ~30 KB with 50 rows). */
export const MAX_SAVED = 12;

/** localStorage, or null where the browser refuses it (private modes, blocked storage). */
function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadHistory(store: Storage | null = storage()): SavedAnswer[] {
  const result = v.safeParse(Stored, store?.getItem(KEY) ?? "[]");
  return result.success ? result.output.slice(0, MAX_SAVED) : [];
}

/** Puts the answer first (a repeated question moves up) and returns the new list. */
export function saveAnswer(answer: SavedAnswer, store: Storage | null = storage()): SavedAnswer[] {
  const list = [answer, ...loadHistory(store).filter((s) => s.question !== answer.question)].slice(
    0,
    MAX_SAVED,
  );
  // A full storage drops the oldest answers until the list fits (or nothing is kept).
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
