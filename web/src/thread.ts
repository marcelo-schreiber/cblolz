/**
 * A conversation: the questions a follow-up comes after, with what the page answered. The API keeps
 * none of it, so the browser sends the last ones with each follow-up (api: FollowUp.java).
 */
import * as v from "valibot";
import type { AskResponse } from "./answer";
import { MAX_QUESTION_LENGTH } from "./config";

export const Turn = v.object({
  question: v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_QUESTION_LENGTH)),
  answer: v.string(),
});
export type Turn = v.InferOutput<typeof Turn>;

/** Questions kept before the one on screen. */
export const MAX_BEFORE = 9;
/** What the API takes: more is refused. */
const MAX_SENT = 2;
const MAX_SENT_BYTES = 1_500;

const bytes = (text: string) => new TextEncoder().encode(text).length;

/** The first lines of a text that fit. */
function fit(text: string, room: number): string {
  const lines = text.split("\n");
  while (lines.length > 0 && bytes(lines.join("\n")) > room) lines.pop();
  return lines.join("\n");
}

/** What an answer lists: its items or, when it says them in a sentence or a chart, the rows. */
function listed({ items, data, games }: AskResponse): string[] {
  if (items.length > 0) return items.map(({ label, value }) => `${label}: ${value}`);
  if (data === null || data.rows.length < 2) return [];
  return data.rows.map((row) =>
    row
      .filter((_, i) => data.columns[i] !== games?.column)
      .map((cell) => (typeof cell === "object" ? JSON.stringify(cell) : String(cell)))
      .join(", "),
  );
}

/** An answer as a turn: its list is numbered, as the next question may ask about "the third". */
export function turnOf(question: string, response: AskResponse): Turn {
  const list = listed(response).map((line, i) => `${i + 1}. ${line}`);
  return { question, answer: fit([response.answer, ...list].join("\n"), MAX_SENT_BYTES) };
}

/** The last turns, as much of them as the API takes: the newest one goes first for the room. */
export function toSend(turns: Turn[]): Turn[] {
  const sent: Turn[] = [];
  let room = MAX_SENT_BYTES;
  for (const { question, answer } of turns.slice(-MAX_SENT).reverse()) {
    room -= bytes(question);
    if (room < 0) break;
    const cut = fit(answer, room);
    room -= bytes(cut);
    sent.unshift({ question, answer: cut });
  }
  return sent;
}
