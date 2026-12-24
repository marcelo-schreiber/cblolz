import { describe, expect, it } from "vitest";
import type { AskResponse } from "./answer";
import { formatCell } from "./format";
import { renderAnswer } from "./render";

const HOSTILE = '<img src=x onerror="alert(1)"><script>alert(2)</script>';

function answer(overrides: Partial<AskResponse> = {}): AskResponse {
  return {
    answer: "Disamis, com 7.",
    items: [],
    assumptions: ["Considerei os playoffs."],
    data: { columns: ["player", "first_bloods"], rows: [["Disamis", 7]] },
    notes: [],
    chart: null,
    games: null,
    ...overrides,
  };
}

describe("renderAnswer", () => {
  it("shows the answer, the rows and the assumptions, never SQL", () => {
    const view = renderAnswer("Quem?", answer());

    expect(view.querySelector(".result-question")?.textContent).toBe("Quem?");
    expect(view.querySelector(".result-answer")?.textContent).toBe("Disamis, com 7.");
    expect([...view.querySelectorAll("th")].map((th) => th.textContent)).toEqual([
      "player",
      "first bloods",
    ]);
    expect([...view.querySelectorAll("td")].map((td) => td.textContent)).toEqual(["Disamis", "7"]);
    expect(view.querySelector("td:last-child")?.className).toBe("num");
    expect([...view.querySelectorAll(".result-sub")].map((t) => t.textContent)).toEqual([
      "Suposições",
      "Dados (1)",
    ]);
    expect(view.querySelector(".assumptions li")?.textContent).toBe("Considerei os playoffs.");
    expect(view.querySelector("code")).toBeNull();
    expect(view.querySelector(".answer-list")).toBeNull();
  });

  it("never turns what the LLM wrote into HTML", () => {
    const view = renderAnswer(
      HOSTILE,
      answer({
        answer: HOSTILE,
        items: [{ label: HOSTILE, value: HOSTILE }],
        assumptions: [HOSTILE],
        notes: [HOSTILE],
        data: { columns: [HOSTILE], rows: [[HOSTILE]] },
      }),
    );

    expect(view.querySelector("img")).toBeNull();
    expect(view.querySelector("script")).toBeNull();
    expect(view.querySelector(".result-answer")?.textContent).toBe(HOSTILE);
    expect(view.querySelector("td")?.textContent).toBe(HOSTILE);
    expect(view.querySelector(".answer-label")?.textContent).toBe(HOSTILE);
  });

  const charted = (overrides: Partial<AskResponse> = {}) =>
    answer({
      items: [
        { label: "Disamis", value: "7" },
        { label: "Tinowns", value: "5" },
      ],
      data: {
        columns: ["player", "first_bloods"],
        rows: [
          ["Disamis", 7],
          ["Tinowns", 5],
        ],
      },
      chart: { type: "bar", x: "player", y: ["first_bloods"], series: null },
      ...overrides,
    });

  it("shows a chart with the rows one tab away, instead of the list", () => {
    const view = renderAnswer("Top 2?", charted());

    const tabs = [...view.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(["Gráfico de barras", "Dados (2)"]);
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false"]);
    expect(view.querySelector("cz-chart")).not.toBeNull();
    expect(view.querySelector<HTMLElement>("#panel-data")?.hidden).toBe(true);
    expect(view.querySelectorAll("#panel-data td")).toHaveLength(4);
    expect(view.querySelector(".answer-list")).toBeNull();
  });
});

describe("games in an answer", () => {
  const GAME = "LOLTMNT01_472375";
  const ref = (id: string, t: number | null) => ({ id, label: `Jogo ${id}`, t, vod: false });

  it("one game: a button under the answer, and its id never shown", () => {
    const view = renderAnswer(
      "Primeiro abate?",
      answer({
        data: { columns: ["Jogador", "Jogo", "Segundo do lance"], rows: [["Tutsz", GAME, 448]] },
        games: { column: "Jogo", rows: [ref(GAME, 448)] },
      }),
    );

    const open = view.querySelector(".replay-open [data-replay]");
    expect(open?.textContent?.trim()).toBe("Assistir ao lance (7:28)");
    expect(open?.getAttribute("aria-label")).toBe(`Assistir ao lance (7:28): Jogo ${GAME}`);
    expect(view.querySelector(".replay-game")?.textContent).toBe(`Jogo ${GAME}`);
    expect([...view.querySelectorAll("th")].map((th) => th.textContent)).toEqual([
      "Jogador",
      "Segundo do lance",
    ]);
    expect([...view.querySelectorAll("td")].map((td) => td.textContent)).not.toContain(GAME);
  });

  it("several games: a button on each row", () => {
    const view = renderAnswer(
      "Jogos mais longos?",
      answer({
        data: {
          columns: ["Jogo", "Minutos"],
          rows: [
            ["A_1", 47],
            ["B_2", 45],
          ],
        },
        games: { column: "Jogo", rows: [ref("A_1", null), ref("B_2", null)] },
      }),
    );

    expect(view.querySelector(".replay-open")).toBeNull();
    const rows = [...view.querySelectorAll("tbody [data-replay]")];
    expect(rows.map((b) => b.getAttribute("data-replay"))).toEqual(["0", "1"]);
    expect(rows[0]!.textContent?.trim()).toBe("Assistir");
    expect(view.querySelector("tbody .replay-game")?.textContent).toBe("Jogo A_1");
  });
});

describe("format", () => {
  it("writes cells in Portuguese, without thousands separators", () => {
    expect(formatCell(2025)).toBe("2025");
    expect(formatCell(52.345)).toBe("52,35");
    expect(formatCell(null)).toBe("—");
    expect(formatCell(true)).toBe("sim");
    expect(formatCell(["Ahri", "Azir"])).toBe("Ahri, Azir");
    expect(formatCell({ a: 1 })).toBe('{"a":1}');
  });
});
