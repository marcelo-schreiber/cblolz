import { describe, expect, it } from "vitest";
import type { AskResponse } from "./api";
import {
  feedbackPayload,
  renderFeedback,
  sendFeedback,
  type FeedbackPayload,
  MAX_COMMENT_LENGTH,
} from "./feedback";

const RESPONSE: AskResponse = {
  answer: "Os líderes em first blood:",
  items: [{ label: "Tinowns", value: "9" }],
  assumptions: ["Split 2 inclui os playoffs."],
  data: { columns: ["Jogador", "First bloods"], rows: [["Tinowns", 9]] },
  notes: [],
  chart: null,
  games: null,
};

describe("feedbackPayload", () => {
  it("carries the verdict, the trimmed comment and what the page showed", () => {
    expect(feedbackPayload("Quem?", RESPONSE, "wrong", "  faltou um  ")).toEqual({
      verdict: "wrong",
      comment: "faltou um",
      question: "Quem?",
      answer: RESPONSE.answer,
      items: RESPONSE.items,
      assumptions: RESPONSE.assumptions,
      notes: [],
      data: RESPONSE.data,
    });
  });

  it("cuts the comment to the Worker's limit", () => {
    const payload = feedbackPayload("Quem?", RESPONSE, "wrong", "a".repeat(900));
    expect(payload.comment).toHaveLength(MAX_COMMENT_LENGTH);
  });

  it("leaves the rows out when they would pass the Worker's body limit", () => {
    const big: AskResponse = {
      ...RESPONSE,
      data: { columns: ["x"], rows: Array.from({ length: 50 }, () => ["á".repeat(400)]) },
    };
    const payload = feedbackPayload("Quem?", big, "right", "");
    expect(payload.data).toBeNull();
    expect(payload.answer).toBe(RESPONSE.answer);
  });
});

describe("sendFeedback", () => {
  const payload = feedbackPayload("Quem?", RESPONSE, "right", "");

  it("posts JSON to /feedback without credentials", async () => {
    let seen: { url: string; init: RequestInit | undefined } | undefined;
    const fetch = (async (url: string, init?: RequestInit) => {
      seen = { url, init };
      return new Response(null, { status: 204 });
    }) as typeof globalThis.fetch;

    expect(await sendFeedback(payload, { baseUrl: "https://w.example", fetch })).toBe(true);
    expect(seen?.url).toBe("https://w.example/feedback");
    expect(seen?.init?.method).toBe("POST");
    expect(seen?.init?.credentials).toBe("omit");
    expect(JSON.parse(String(seen?.init?.body))).toEqual(payload);
  });

  it("is false on an error status, a network failure or a timeout", async () => {
    const status = (async () => new Response("{}", { status: 429 })) as typeof fetch;
    const network = (async () => {
      throw new TypeError("NetworkError");
    }) as typeof fetch;
    const hang = ((_: string, init?: RequestInit) =>
      new Promise((_, reject) =>
        init?.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError"))),
      )) as typeof fetch;

    expect(await sendFeedback(payload, { baseUrl: "", fetch: status })).toBe(false);
    expect(await sendFeedback(payload, { baseUrl: "", fetch: network })).toBe(false);
    expect(await sendFeedback(payload, { baseUrl: "", fetch: hang, timeoutMs: 10 })).toBe(false);
  });
});

describe("renderFeedback", () => {
  function mount(results: boolean[]) {
    const sent: FeedbackPayload[] = [];
    const view = renderFeedback("Quem?", RESPONSE, async (payload) => {
      sent.push(payload);
      return results.shift() ?? true;
    });
    document.body.replaceChildren(view);
    const q = <T extends HTMLElement>(selector: string) => view.querySelector<T>(selector)!;
    return { view, sent, q };
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("sends right at once and thanks", async () => {
    const { sent, q } = mount([true]);
    q<HTMLButtonElement>('[data-verdict="right"]').click();
    await tick();

    expect(sent.map((p) => p.verdict)).toEqual(["right"]);
    expect(q(".feedback-status").textContent).toBe("Obrigado.");
    expect(q(".feedback-choices").hidden).toBe(true);
  });

  it("asks for an optional comment before sending wrong", async () => {
    const { sent, q } = mount([true]);
    q<HTMLButtonElement>('[data-verdict="wrong"]').click();
    expect(sent).toEqual([]);
    expect(q(".feedback-form").hidden).toBe(false);

    q<HTMLTextAreaElement>("textarea").value = "Faltou o Brance.";
    q<HTMLFormElement>(".feedback-form").requestSubmit();
    await tick();

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ verdict: "wrong", comment: "Faltou o Brance." });
    expect(q(".feedback-status").textContent).toBe("Obrigado.");
    expect(q(".feedback-form").hidden).toBe(true);
  });

  it("lets the visitor try again when sending fails", async () => {
    const { sent, q } = mount([false, true]);
    const right = q<HTMLButtonElement>('[data-verdict="right"]');
    right.click();
    await tick();
    expect(q(".feedback-status").textContent).toBe("Não deu para enviar.");
    expect(right.disabled).toBe(false);

    right.click();
    await tick();
    expect(sent).toHaveLength(2);
    expect(q(".feedback-status").textContent).toBe("Obrigado.");
  });
});
