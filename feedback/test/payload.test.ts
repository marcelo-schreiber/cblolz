import { describe, expect, it } from "vitest";
import { parseFeedback } from "../src/payload";
import { VALID } from "./sample";

describe("parseFeedback", () => {
  it("accepts what the site sends, trimming the visitor's text", () => {
    const parsed = parseFeedback(VALID);
    expect(parsed).toEqual({
      ...VALID,
      comment: "Faltou o Brance.",
      question: "Quem teve mais first bloods no split 2?",
    });
  });

  it("accepts a refusal (no data) and a missing comment", () => {
    const { comment: _, ...rest } = VALID;
    const parsed = parseFeedback({ ...rest, verdict: "right", items: [], data: null });
    expect(parsed?.comment).toBe("");
    expect(parsed?.data).toBeNull();
  });

  it("keeps only the known fields", () => {
    const parsed = parseFeedback({
      ...VALID,
      ip: "1.2.3.4",
      items: [{ label: "a", value: "1", x: 1 }],
    });
    expect(parsed).not.toHaveProperty("ip");
    expect(parsed?.items).toEqual([{ label: "a", value: "1" }]);
  });

  it.each([
    ["not an object", []],
    ["unknown verdict", { ...VALID, verdict: "maybe" }],
    ["empty question", { ...VALID, question: "   " }],
    ["question too long", { ...VALID, question: "a".repeat(501) }],
    ["comment too long", { ...VALID, comment: "a".repeat(501) }],
    ["number as question", { ...VALID, question: 42 }],
    ["item without value", { ...VALID, items: [{ label: "a" }] }],
    ["too many items", { ...VALID, items: Array(51).fill({ label: "a", value: "1" }) }],
    ["assumption not a string", { ...VALID, assumptions: [1] }],
    ["row of the wrong width", { ...VALID, data: { columns: ["a"], rows: [[1, 2]] } }],
    ["too many rows", { ...VALID, data: { columns: ["a"], rows: Array(51).fill([1]) } }],
    ["data without rows", { ...VALID, data: { columns: ["a"] } }],
    ["terminal escape in the comment", { ...VALID, comment: "\u001b]0;pwned\u0007" }],
    ["C1 control in the answer", { ...VALID, answer: "a\u009bb" }],
    ["bidi override in a cell", { ...VALID, data: { columns: ["a"], rows: [["‮abc"]] } }],
    // Shows as nothing to a person, but a program reads it (WB-002).
    ["tag characters in the comment", { ...VALID, comment: "ok\u{e0049}\u{e0047}" }],
    ["zero-width space in the question", { ...VALID, question: "a\u200bb" }],
    [
      "numbers that grow when stored",
      { ...VALID, data: { columns: ["a"], rows: [[Array(2_000).fill(1e20)]] } },
    ],
    [
      "a cell nested too deep",
      { ...VALID, data: { columns: ["a"], rows: [[JSON.parse("[".repeat(20) + "]".repeat(20))]] } },
    ],
    ["escape in a column name", { ...VALID, data: { columns: ["\u001b[31m"], rows: [] } }],
    ["escape in a nested key", { ...VALID, data: { columns: ["a"], rows: [[{ "\u001b": 1 }]] } }],
  ])("refuses %s", (_, body) => {
    expect(parseFeedback(body)).toBeNull();
  });

  it("allows emoji made of several characters", () => {
    expect(parseFeedback({ ...VALID, comment: "👩‍💻 ❤️" })?.comment).toBe("👩‍💻 ❤️");
  });

  it("allows line breaks and tabs in the comment", () => {
    expect(parseFeedback({ ...VALID, comment: "linha 1\nlinha\t2\r\n" })?.comment).toBe(
      "linha 1\nlinha\t2",
    );
  });
});
