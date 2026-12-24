/**
 * "Right or wrong?" under an answer. The verdict goes to the feedback Worker on Cloudflare (not to
 * the API on Render), with the question and the answer as the page showed them: a candidate for the
 * eval dataset. One verdict per answer; sending never blocks or breaks the page.
 */
import type { AskResponse } from "./answer";

export type Verdict = "right" | "wrong";

/** The Worker refuses longer comments. */
export const MAX_COMMENT_LENGTH = 500;
/** The Worker refuses bodies over 32 KB; past this, the rows are left out. */
const MAX_PAYLOAD_BYTES = 30_000;
const SEND_TIMEOUT_MS = 10_000;

export interface FeedbackPayload {
  verdict: Verdict;
  comment: string;
  question: string;
  answer: string;
  items: AskResponse["items"];
  assumptions: string[];
  notes: string[];
  data: AskResponse["data"];
}

export function feedbackPayload(
  question: string,
  response: AskResponse,
  verdict: Verdict,
  comment: string,
): FeedbackPayload {
  const payload: FeedbackPayload = {
    verdict,
    comment: comment.trim().slice(0, MAX_COMMENT_LENGTH),
    question,
    answer: response.answer,
    items: response.items,
    assumptions: response.assumptions,
    notes: response.notes,
    data: response.data,
  };
  if (new TextEncoder().encode(JSON.stringify(payload)).length > MAX_PAYLOAD_BYTES) {
    payload.data = null;
  }
  return payload;
}

export interface FeedbackCall {
  feedbackUrl?: string;
  fetch?: typeof fetch;
}

/** True when the Worker stored it; never throws. */
export async function sendFeedback(payload: FeedbackPayload, call: FeedbackCall): Promise<boolean> {
  const doFetch = call.fetch ?? fetch;
  try {
    const response = await doFetch(`${call.feedbackUrl ?? ""}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      credentials: "omit",
    });
    return response.ok;
  } catch {
    return false;
  }
}
