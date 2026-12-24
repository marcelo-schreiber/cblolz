/**
 * The questions this browser asked, with their answers, kept in localStorage (never sent
 * anywhere): opening one shows its answer again without spending a question. What comes back from
 * storage is checked like an API response (anything could have written it), and the page shows it
 * as text only, as any answer.
 */
import { parseAskResponse, type AskResponse } from "./answer";
import { MAX_QUESTION_LENGTH } from "./config";

export interface SavedAnswer {
  question: string;
  response: AskResponse;
}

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
  let raw: unknown;
  try {
    raw = JSON.parse(store?.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const saved: SavedAnswer[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const { question, response } = entry as Record<string, unknown>;
    const parsed = parseAskResponse(response);
    if (typeof question === "string" && question.length <= MAX_QUESTION_LENGTH && parsed) {
      saved.push({ question, response: parsed });
    }
    if (saved.length === MAX_SAVED) break;
  }
  return saved;
}

/** Puts the answer first (a repeated question moves up) and returns the new list. */
export function saveAnswer(
  question: string,
  response: AskResponse,
  store: Storage | null = storage(),
): SavedAnswer[] {
  const list = [
    { question, response },
    ...loadHistory(store).filter((s) => s.question !== question),
  ].slice(0, MAX_SAVED);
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
