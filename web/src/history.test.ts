import { beforeEach, describe, expect, it } from "vitest";
import type { AskResponse } from "./answer";
import { clearHistory, loadHistory, saveConversation } from "./history";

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

const turn = (question: string) => ({ question, typed: null, response: answer("1") });
const talk = (id: string, ...questions: string[]) => ({ id, turns: questions.map(turn) });
const questions = () => loadHistory().map(({ turns }) => turns.map((t) => t.question));

beforeEach(() => localStorage.clear());

describe("history", () => {
  it("reads what anything else wrote there as untrusted", () => {
    localStorage.setItem(
      "cblolz:history",
      JSON.stringify([
        // As it was until 2026-12-31: one answer on its own.
        { question: "ok", response: answer("fine") },
        talk("a1", "um", "dois"),
        { ...talk("../x", "bad id") },
        { id: "a2", turns: [] },
        { question: 7, response: answer("bad question") },
        { question: "no answer", response: { answer: 3 } },
        { question: "x".repeat(501), response: answer("too long") },
        "junk",
      ]),
    );
    expect(questions()).toEqual([["ok"], ["um", "dois"]]);
    expect(loadHistory()[0]!.id).toBe(loadHistory()[0]!.id);

    localStorage.setItem("cblolz:history", "{not json");
    expect(loadHistory()).toEqual([]);
  });

  it("drops the oldest conversations when the storage is full", () => {
    const store = new Map<string, string>();
    const full = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (v.length > 420) throw new DOMException("full", "QuotaExceededError");
        store.set(k, v);
      },
      removeItem: (k: string) => void store.delete(k),
    } as unknown as Storage;
    saveConversation(talk("a", "first"), full);
    saveConversation(talk("b", "second"), full);
    const kept = saveConversation(talk("c", "third"), full);

    expect(kept[0]!.turns[0]!.question).toBe("third");
    expect(kept.length).toBeLessThan(3);
    clearHistory(full);
    expect(loadHistory(full)).toEqual([]);
  });

  it("keeps one of each conversation, and of a question asked again on its own", () => {
    saveConversation(talk("a", "um"));
    saveConversation(talk("b", "dois", "três"));
    saveConversation(talk("a", "um", "quatro"));
    expect(questions()).toEqual([
      ["um", "quatro"],
      ["dois", "três"],
    ]);

    // The longer one stays: only a lone question gives its place.
    saveConversation(talk("c", "um"));
    saveConversation(talk("d", "um"));
    expect(questions()).toEqual([["um"], ["um", "quatro"], ["dois", "três"]]);
  });
});
