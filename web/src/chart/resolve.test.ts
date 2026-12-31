import { describe, expect, it } from "vitest";
import type { AnswerChart, AnswerData } from "../answer";
import { chartOfRows } from "./from-rows";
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
});

describe("an answer without a chart of the model's", () => {
  const drawn = (columns: string[], rows: unknown[][], items: [string, string][] = []) => {
    const chart = chartOfRows(
      items.map(([label, value]) => ({ label, value })),
      { columns, rows } as AnswerData,
    );
    return chart && [chart.type, chart.x, chart.y[0]];
  };

  it("gets one when its rows are names or years with an amount", () => {
    const two = [
      ["Mago", 23, 2.15],
      ["tinowns", 372, 5.65],
    ];
    expect(drawn(["Jogador", "Jogos"], two)).toEqual(["bar", "Jogador", "Jogos"]);
    const said: [string, string][] = [
      ["Mago", "2,15 KDA"],
      ["tinowns", "5,65 KDA"],
    ];
    expect(drawn(["Jogador", "Jogos", "KDA"], two, said)).toEqual(["bar", "Jogador", "KDA"]);
    const years = [
      [2022, 5.1],
      [2023, 4.2],
      [2024, 4.9],
    ];
    expect(drawn(["Ano", "KDA"], years)).toEqual(["line", "Ano", "KDA"]);
  });

  it("gets none when no column is clearly the amount", () => {
    const two = [
      ["Mago", 23, 2.15],
      ["tinowns", 372, 5.65],
    ];
    expect(drawn(["Jogador", "Jogos", "KDA"], two)).toBeNull();
    const titles = [
      [2022, 1, "LOUD"],
      [2023, 2, "LOUD"],
      [2024, 2, "paiN"],
    ];
    expect(drawn(["Ano", "Split", "Time"], titles)).toBeNull();
    expect(drawn(["Jogador"], [["Croc"], ["Route"]])).toBeNull();
  });
});
