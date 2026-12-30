import { describe, expect, it } from "vitest";
import { createApp, nextTick } from "vue";
import type { AskResponse } from "../answer";
import Feedback from "./Feedback.vue";

const RESPONSE: AskResponse = {
  answer: "Os líderes em first blood:",
  items: [{ label: "Tinowns", value: "9" }],
  assumptions: ["Split 2 inclui os playoffs."],
  data: { columns: ["Jogador", "First bloods"], rows: [["Tinowns", 9]] },
  notes: [],
  chart: null,
  heatMap: null,
  games: null,
  share: null,
};

describe("right or wrong", () => {
  function mount(results: boolean[], response = RESPONSE) {
    const sent: Record<string, unknown>[] = [];
    const fetch = (async (_url: unknown, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response(null, { status: (results.shift() ?? true) ? 204 : 503 });
    }) as typeof globalThis.fetch;
    const options = { baseUrl: "", feedbackUrl: "", fetch };
    createApp(Feedback, { question: "Quem?", response, options }).mount(document.body);
    const q = <T extends HTMLElement>(selector: string) =>
      document.body.querySelector<T>(selector)!;
    return { sent, q };
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("asks for an optional comment before sending wrong", async () => {
    const { sent, q } = mount([true]);
    q<HTMLButtonElement>('[data-verdict="wrong"]').click();
    await nextTick();
    expect(sent).toEqual([]);
    expect(q(".feedback-form").hidden).toBe(false);

    q<HTMLTextAreaElement>("textarea").value = "Faltou o Brance.";
    q("textarea").dispatchEvent(new Event("input"));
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

  it("leaves the rows out when they would pass the Worker's body limit", async () => {
    const rows = Array.from({ length: 50 }, () => ["á".repeat(400)]);
    const { sent, q } = mount([true], { ...RESPONSE, data: { columns: ["x"], rows } });
    q<HTMLButtonElement>('[data-verdict="right"]').click();
    await tick();
    expect(sent[0]).toMatchObject({ answer: RESPONSE.answer, data: null });
  });
});
