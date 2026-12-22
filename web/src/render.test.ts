import { describe, expect, it } from "vitest";
import type { AskResponse } from "./api";
import { columnLabel, formatCell, formatWait, isNumericColumn } from "./format";
import { renderAnswer, renderError } from "./render";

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

  it("shows a list answer as numbered lines of name and value", () => {
    const view = renderAnswer(
      "Top 2?",
      answer({
        answer: "Os 2 com mais first bloods:",
        items: [
          { label: "Disamis", value: "7" },
          { label: "Tinowns", value: "" },
        ],
      }),
    );

    const lines = [...view.querySelectorAll(".answer-list li")];
    expect(lines).toHaveLength(2);
    expect(lines[0]!.querySelector(".answer-label")?.textContent).toBe("Disamis");
    expect(lines[0]!.querySelector(".answer-value")?.textContent).toBe("7");
    expect(lines[1]!.querySelector(".answer-value")).toBeNull();
    expect(view.querySelector(".answer-list")?.classList.contains("wide")).toBe(false);
  });

  it("gives names with a detail the whole width, the detail on its own line", () => {
    const view = renderAnswer(
      "Recorde?",
      answer({
        items: [
          { label: "TitaN — INTZ x RED Canids · CBLOL 2023", value: "18 abates" },
          { label: "Kabum-Sub", value: "3" },
        ],
      }),
    );

    expect(view.querySelector(".answer-list")?.classList.contains("wide")).toBe(true);
    const labels = [...view.querySelectorAll(".answer-label")];
    expect(labels[0]!.querySelector(".answer-detail")?.textContent).toBe(
      "INTZ x RED Canids · CBLOL 2023",
    );
    expect(labels[1]!.textContent).toBe("Kabum-Sub");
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

  it("leaves out what the API did not send", () => {
    const view = renderAnswer("2024?", answer({ data: null, assumptions: [] }));

    expect(view.querySelector("table")).toBeNull();
    expect(view.querySelector(".assumptions")).toBeNull();
  });

  it("shows what a limit cut from the result", () => {
    const view = renderAnswer(
      "Todos?",
      answer({ notes: ["Mostrando só as 50 primeiras linhas."] }),
    );

    expect(view.querySelector(".result-notes")?.textContent).toContain("50 primeiras");
  });

  it("shows no table when the query returned no rows", () => {
    const view = renderAnswer("x", answer({ data: { columns: ["n"], rows: [] } }));

    expect(view.querySelector("table")).toBeNull();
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

  it("saves the chart as an image titled with the question", () => {
    const view = renderAnswer("Top 2?", charted());
    const chart = view.querySelector("cz-chart") as HTMLElement & { exportPng: unknown };
    const titles: string[] = [];
    chart.exportPng = async (title: string) => void titles.push(title);

    view.querySelector<HTMLButtonElement>("[data-download]")!.click();

    expect(titles).toEqual(["Top 2?"]);
  });

  it("moves between the chart and the rows with the arrow keys", () => {
    const view = renderAnswer("Top 2?", charted());
    const tablist = view.querySelector('[role="tablist"]')!;

    tablist.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));

    expect(view.querySelector("#tab-data")?.getAttribute("aria-selected")).toBe("true");
    expect(view.querySelector<HTMLElement>("#tab-data")?.tabIndex).toBe(0);
    expect(view.querySelector<HTMLElement>("#panel-data")?.hidden).toBe(false);
    expect(view.querySelector<HTMLElement>("#panel-chart")?.hidden).toBe(true);
  });

  it("keeps the list when the chart names a column the rows lack", () => {
    const view = renderAnswer(
      "Top 2?",
      charted({ chart: { type: "bar", x: "player", y: ["kills"], series: null } }),
    );

    expect(view.querySelector('[role="tab"]')).toBeNull();
    expect(view.querySelectorAll(".answer-list li")).toHaveLength(2);
  });

  it("keeps hostile column names as text next to a chart", () => {
    const view = renderAnswer(
      "x",
      charted({
        data: {
          columns: [HOSTILE, "n"],
          rows: [
            [HOSTILE, 1],
            ["b", 2],
          ],
        },
        chart: { type: "bar", x: HOSTILE, y: ["n"], series: null },
      }),
    );

    expect(view.querySelector("cz-chart")).not.toBeNull();
    expect(view.querySelector("img")).toBeNull();
    expect(view.querySelector("script")).toBeNull();
    expect(view.querySelector("th")?.textContent).toBe(HOSTILE);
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

  it("keeps a hostile game name as text", () => {
    const view = renderAnswer(
      "x",
      answer({
        data: { columns: ["Jogo"], rows: [[GAME]] },
        games: { column: "Jogo", rows: [{ id: GAME, label: HOSTILE, t: null, vod: false }] },
      }),
    );

    expect(view.querySelector("img")).toBeNull();
    expect(view.querySelector("script")).toBeNull();
    expect(view.querySelector(".replay-game")?.textContent).toBe(HOSTILE);
  });
});

describe("renderError", () => {
  it("shows the API's message and how long to wait", () => {
    const view = renderError({
      kind: "api",
      code: "DAILY_LIMIT",
      message: "O limite diário acabou.",
      status: 429,
      retryAfterSeconds: 3700,
    });

    expect(view.getAttribute("role")).toBe("alert");
    expect(view.textContent).toContain("Limite diário atingido");
    expect(view.textContent).toContain("O limite diário acabou.");
    expect(view.textContent).toContain("1 h 1 min");
  });

  it("keeps the API's message as text", () => {
    const view = renderError({ kind: "api", code: "X", message: HOSTILE });

    expect(view.querySelector("img")).toBeNull();
    expect(view.textContent).toContain("Algo deu errado");
  });
});

describe("format", () => {
  it("turns snake_case column names into words", () => {
    expect(columnLabel("avg_kill_participation")).toBe("avg kill participation");
    expect(columnLabel("Participação média")).toBe("Participação média");
    expect(columnLabel("_")).toBe("_");
  });

  it("writes cells in Portuguese, without thousands separators", () => {
    expect(formatCell(2025)).toBe("2025");
    expect(formatCell(52.345)).toBe("52,35");
    expect(formatCell(null)).toBe("—");
    expect(formatCell(true)).toBe("sim");
    expect(formatCell(["Ahri", "Azir"])).toBe("Ahri, Azir");
    expect(formatCell({ a: 1 })).toBe('{"a":1}');
  });

  it("aligns only all-number columns", () => {
    const rows = [
      [1, "a", null],
      [null, "b", null],
    ];
    expect(isNumericColumn(rows, 0)).toBe(true);
    expect(isNumericColumn(rows, 1)).toBe(false);
    expect(isNumericColumn(rows, 2)).toBe(false);
  });

  it("writes waits for people", () => {
    expect(formatWait(42)).toBe("42 s");
    expect(formatWait(60)).toBe("1 min");
    expect(formatWait(95)).toBe("1 min 35 s");
    expect(formatWait(7200)).toBe("2 h");
  });
});
