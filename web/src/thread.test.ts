import { expect, it } from "vitest";
import type { AskResponse } from "./answer";
import { toSend } from "./thread";

const ANSWER: AskResponse = {
  answer: "",
  items: [],
  assumptions: [],
  data: { columns: ["n"], rows: [[1]] },
  notes: [],
  chart: null,
  heatMap: null,
  games: null,
  share: null,
};

it("sends no more than the API takes (2 turns, 1,500 bytes), the newest first for the room", () => {
  const list = Array.from({ length: 50 }, (_, i) => `${i + 1}. João: ${i} abates`).join("\n");
  const turn = (question: string, answer: string) => ({
    question,
    response: { ...ANSWER, answer },
  });

  const sent = toSend([turn("a", "1"), turn("b", list), turn("ç".repeat(400), list)]);

  const bytes = new TextEncoder().encode(sent.map((t) => t.question + t.answer).join("")).length;
  expect(bytes).toBeLessThanOrEqual(1_500);
  expect(sent.at(-1)!.question).toBe("ç".repeat(400));
  // Whole lines only: a cut number would be a wrong one.
  expect(list.startsWith(`${sent.at(-1)!.answer}\n`)).toBe(true);
  expect(toSend([turn("a", "1"), turn("b", "2"), turn("c", "3")])).toHaveLength(2);
});
