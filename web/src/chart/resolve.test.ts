import { describe, expect, it } from "vitest";
import type { AnswerChart } from "../api";
import { resolveChart } from "./resolve";

const chart = (type: AnswerChart["type"], x: string, series: string | null = null) => ({
  type,
  x,
  y: ["KDA"],
  series,
});

const bySplit = {
  columns: ["Jogador", "Ano", "Split", "Jogos", "KDA"],
  rows: [
    ["tinowns", 2022, 1, 18, 5.57],
    ["tinowns", 2022, 2, 33, 9.34],
    ["tinowns", 2023, 1, 29, 6.13],
    ["tinowns", 2026, null, 14, 2.63],
  ],
};

describe("resolveChart", () => {
  it.each([
    ["bar", "Split"],
    ["bar", "Ano"],
    ["line", "Ano"],
  ] as const)("names each bar when the x column repeats (%s by %s)", (type, x) => {
    const resolved = resolveChart(chart(type, x), bySplit)!;

    expect(resolved.type).toBe("bar");
    expect(resolved.columns[resolved.x]).toBe("Ano e Split");
    expect(resolved.rows.map((row) => row[resolved.x])).toEqual([
      "2022\nSplit 1",
      "2022\nSplit 2",
      "2023\nSplit 1",
      "2026",
    ]);
    expect(resolved.rows.map((row) => row[resolved.y[0]!])).toEqual([5.57, 9.34, 6.13, 2.63]);
  });

  it("leaves a chart whose x column names each row, or that groups by a series", () => {
    const byYear = {
      columns: ["Ano", "KDA"],
      rows: [
        [2022, 7.67],
        [2023, 5.91],
      ],
    };
    expect(resolveChart(chart("line", "Ano"), byYear)).toMatchObject({ type: "line", x: 0 });
    expect(resolveChart(chart("line", "Ano", "Split"), bySplit)).toMatchObject({
      type: "line",
      x: 1,
      series: 2,
    });
    expect(resolveChart(chart("scatter", "Ano"), bySplit)).toMatchObject({ x: 1 });
  });

  it("leaves rows that no other column tells apart", () => {
    const repeated = {
      columns: ["Split", "KDA"],
      rows: [
        [1, 5],
        [1, 6],
      ],
    };
    expect(resolveChart(chart("bar", "Split"), repeated)).toMatchObject({ type: "bar", x: 0 });
  });
});
