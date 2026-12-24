import { describe, expect, it } from "vitest";
import type { AskResponse } from "./answer";
import { feedbackPayload, renderFeedback, type FeedbackPayload } from "./feedback";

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
