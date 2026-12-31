import { beforeEach, describe, expect, it } from "vitest";
import type { AskResponse } from "./answer";
import { clearHistory, loadHistory, saveAnswer } from "./history";

const answer = (text: string): AskResponse => ({
  answer: text,
  items: [],
  assumptions: [],
  data: { columns: ["n"], rows: [[1]] },
  notes: [],
  chart: null,
  heatMap: null,
  games: null,
  share: null,
});

const entry = (question: string) => ({ question, response: answer("1"), previous: [] });

beforeEach(() => localStorage.clear());

describe("history", () => {
  it("reads what anything else wrote there as untrusted", () => {
    localStorage.setItem(
      "cblolz:history",
      JSON.stringify([
        { question: "ok", response: answer("fine") },
        { question: 7, response: answer("bad question") },
        { question: "no answer", response: { answer: 3 } },
        { question: "x".repeat(501), response: answer("too long") },
        "junk",
      ]),
    );
    expect(loadHistory().map((s) => s.question)).toEqual(["ok"]);

    localStorage.setItem("cblolz:history", "{not json");
    expect(loadHistory()).toEqual([]);
  });

  it("drops the oldest answers when the storage is full", () => {
    const store = new Map<string, string>();
    const full = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (v.length > 400) throw new DOMException("full", "QuotaExceededError");
        store.set(k, v);
      },
      removeItem: (k: string) => void store.delete(k),
    } as unknown as Storage;
    saveAnswer(entry("first"), full);
    saveAnswer(entry("second"), full);
    const kept = saveAnswer(entry("third"), full);

    expect(kept[0]!.question).toBe("third");
    expect(kept.length).toBeLessThan(3);
    clearHistory(full);
    expect(loadHistory(full)).toEqual([]);
  });
});
