import { beforeEach, describe, expect, it } from "vitest";
import type { AskResponse } from "./api";
import { MAX_SAVED, clearHistory, loadHistory, saveAnswer } from "./history";

const answer = (text: string): AskResponse => ({
  answer: text,
  items: [],
  assumptions: [],
  data: { columns: ["n"], rows: [[1]] },
  notes: [],
  chart: null,
  games: null,
});

beforeEach(() => localStorage.clear());

describe("history", () => {
  it("keeps the newest first, moves a repeated question up and keeps at most MAX_SAVED", () => {
    for (let i = 0; i < MAX_SAVED + 3; i++) saveAnswer(`q${i}`, answer(`a${i}`));
    saveAnswer("q5", answer("again"));

    const list = loadHistory();
    expect(list).toHaveLength(MAX_SAVED);
    expect(list[0]).toEqual({ question: "q5", response: answer("again") });
    expect(list.filter((s) => s.question === "q5")).toHaveLength(1);
  });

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
    saveAnswer("first", answer("1"), full);
    saveAnswer("second", answer("2"), full);
    const kept = saveAnswer("third", answer("3"), full);

    expect(kept[0]!.question).toBe("third");
    expect(kept.length).toBeLessThan(3);
    clearHistory(full);
    expect(loadHistory(full)).toEqual([]);
  });
});
