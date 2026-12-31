/**
 * What the API needs of a conversation to understand the next question. It keeps none of it, so the
 * browser sends the last turns with each follow-up (api: FollowUp.java).
 */
import type { AskResponse } from "./answer";
import type { Turn } from "./history";

/** A question and its answer in words, as the API takes them. */
export interface Said {
  question: string;
  answer: string;
}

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

/** Its list is numbered, as the next question may ask about "the third". */
function words(response: AskResponse): string {
  return [response.answer, ...listed(response).map((line, i) => `${i + 1}. ${line}`)].join("\n");
}

/** Nothing in the data answers it: it says what is missing, with no rows. */
export const isRefusal = ({ data, items }: AskResponse): boolean =>
  data === null && items.length === 0;

/**
 * The last turns with an answer, as much of them as the API takes: the newest goes first for the
 * room.
 */
export function toSend(turns: Pick<Turn, "question" | "response">[]): Said[] {
  const sent: Said[] = [];
  let room = MAX_SENT_BYTES;
  const answered = turns.filter(({ response }) => !isRefusal(response));
  for (const { question, response } of answered.slice(-MAX_SENT).reverse()) {
    room -= bytes(question);
    if (room < 0) break;
    const answer = fit(words(response), room);
    room -= bytes(answer);
    sent.unshift({ question, answer });
  }
  return sent;
}
