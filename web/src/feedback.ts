/**
 * "Right or wrong?" under an answer. The verdict goes to the feedback Worker on Cloudflare (not to
 * the API on Render), with the question and the answer as the page showed them: a candidate for the
 * eval dataset. One verdict per answer; sending never blocks or breaks the page.
 */
import type { AskResponse } from "./api";
import { h } from "./render";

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
  baseUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** True when the Worker stored it; never throws. */
export async function sendFeedback(payload: FeedbackPayload, call: FeedbackCall): Promise<boolean> {
  const doFetch = call.fetch ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), call.timeoutMs ?? SEND_TIMEOUT_MS);
  try {
    const response = await doFetch(`${call.baseUrl}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
      credentials: "omit",
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The block under an answer: "Certa" sends at once; "Errada" first opens an optional comment.
 */
export function renderFeedback(
  question: string,
  response: AskResponse,
  send: (payload: FeedbackPayload) => Promise<boolean>,
): HTMLElement {
  const right = h("button", {
    class: "btn btn-outline btn-sm",
    text: "Certa",
    attrs: { type: "button", "data-verdict": "right" },
  }) as HTMLButtonElement;
  const wrong = h("button", {
    class: "btn btn-outline btn-sm",
    text: "Errada",
    attrs: { type: "button", "data-verdict": "wrong" },
  }) as HTMLButtonElement;
  const comment = h("textarea", {
    attrs: {
      rows: "2",
      maxlength: String(MAX_COMMENT_LENGTH),
      placeholder: "O que está errado? (opcional)",
      "aria-label": "O que está errado",
    },
  }) as HTMLTextAreaElement;
  const submit = h("button", {
    class: "btn btn-primary btn-sm",
    text: "Enviar",
    attrs: { type: "submit" },
  }) as HTMLButtonElement;
  const form = h("form", { class: "feedback-form" }, comment, submit) as HTMLFormElement;
  form.hidden = true;
  const status = h("p", { class: "mono-label feedback-status", attrs: { role: "status" } });
  const choices = h("div", { class: "feedback-choices" }, right, wrong);
  const block = h(
    "div",
    { class: "feedback" },
    h(
      "div",
      { class: "feedback-row" },
      h("span", { class: "mono-label muted", text: "A resposta está certa?" }),
      choices,
    ),
    form,
    status,
  );

  let sending = false;
  async function deliver(verdict: Verdict) {
    if (sending) return;
    sending = true;
    for (const button of [right, wrong, submit]) button.disabled = true;
    comment.disabled = true;
    status.textContent = "Enviando…";
    const ok = await send(
      feedbackPayload(question, response, verdict, verdict === "wrong" ? comment.value : ""),
    );
    sending = false;
    if (ok) {
      choices.hidden = true;
      form.hidden = true;
      status.textContent = "Obrigado.";
      return;
    }
    for (const button of [right, wrong, submit]) button.disabled = false;
    comment.disabled = false;
    status.textContent = "Não deu para enviar.";
  }

  right.addEventListener("click", () => void deliver("right"));
  wrong.addEventListener("click", () => {
    form.hidden = false;
    wrong.setAttribute("aria-pressed", "true");
    comment.focus();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void deliver("wrong");
  });
  return block;
}
