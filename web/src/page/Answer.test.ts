import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, h, type App } from "vue";
import type { AskResponse } from "../answer";
import { formatCell } from "../format";
import Answer from "./Answer.vue";

// Chart.js has no canvas to draw on here.
const chartCode = vi.hoisted(() => ({ loads: true }));
vi.mock("../chart/AnswerChart.vue", () => ({
  get default() {
    if (!chartCode.loads) throw new Error("offline");
    return { template: "", render: () => h("canvas") };
  },
}));

const HOSTILE = '<img src=x onerror="alert(1)"><script>alert(2)</script>';

function answer(overrides: Partial<AskResponse> = {}): AskResponse {
  return {
    answer: "Disamis, com 7.",
    items: [],
    assumptions: ["Considerei os playoffs."],
    data: { columns: ["player", "first_bloods"], rows: [["Disamis", 7]] },
    notes: [],
    chart: null,
    heatMap: null,
    games: null,
    share: null,
    ...overrides,
  };
}

let app: App | undefined;
afterEach(() => app?.unmount());

function show(question: string, response: AskResponse): HTMLElement {
  const from = { is: "api" };
  app = createApp(Answer, { question, previous: [], response, from, options: { baseUrl: "" } });
  const holder = document.createElement("div");
  app.mount(holder);
  return holder;
}
const text = (e: Element | null | undefined) => e?.textContent?.trim();

describe("an answer", () => {
  it("shows the answer, the rows and the assumptions, never SQL", () => {
    const view = show("Quem?", answer());

    expect(view.querySelector(".result-question")?.textContent).toBe("Quem?");
    expect(view.querySelector(".result-answer")?.textContent).toBe("Disamis, com 7.");
    expect([...view.querySelectorAll("th")].map(text)).toEqual(["player", "first bloods"]);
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

  it("shows the regions of a heat map beside the map, without the total", async () => {
    const view = show(
      "Onde?",
      answer({
        data: {
          columns: ["Região do mapa", "Vezes", "Parte (%)"],
          rows: [
            ["Rota do topo", 3, 75],
            ["Rota do meio", 1, 25],
            ["Mapa todo", 4, 100],
          ],
        },
        heatMap: { size: 2, cells: [3, 0, 0, 1] },
      }),
    );
    await vi.waitFor(() => expect(view.querySelector(".heat")).not.toBeNull());

    expect([...view.querySelectorAll(".heat li .name")].map(text)).toEqual([
      "Rota do topo",
      "Rota do meio",
    ]);
    expect(text(view.querySelector(".heat .here"))).toBe("4 no total");
  });

  it("never turns what the LLM wrote into HTML", () => {
    const view = show(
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
    expect(text(view.querySelector(".answer-label"))).toBe(HOSTILE);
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

  it("shows a chart with the rows one tab away, instead of the list", async () => {
    const view = show("Top 2?", charted());

    const tabs = [...view.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(["Gráfico de barras", "Dados (2)"]);
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false"]);
    await vi.waitFor(() => expect(view.querySelector("canvas")).not.toBeNull());
    expect(view.querySelector<HTMLElement>("#panel-data")?.hidden).toBe(true);
    expect(view.querySelectorAll("#panel-data td")).toHaveLength(4);
    expect(view.querySelector(".answer-list")).toBeNull();
  });

  it("shows the list and the rows when the chart's code does not load", async () => {
    chartCode.loads = false;
    const view = show("Top 2?", charted());

    await vi.waitFor(() => expect(view.querySelectorAll(".answer-list li")).toHaveLength(2));
    expect(view.querySelector('[role="tab"]')).toBeNull();
    expect(view.querySelectorAll("td")).toHaveLength(4);
  });
});

describe("games in an answer", () => {
  const GAME = "LOLTMNT01_472375";
  const ref = (id: string, t: number | null) => ({ id, label: `Jogo ${id}`, t, vod: false });

  it("one game: a button under the answer, and its id never shown", () => {
    const view = show(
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
    // Seconds of the game are shown as its clock.
    expect([...view.querySelectorAll("th")].map(text)).toEqual(["Jogador", "Tempo do lance"]);
    expect([...view.querySelectorAll("td")].map(text)).toEqual(["Tutsz", "7:28"]);
  });

  it("several games: a button on each row", () => {
    const view = show(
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
    expect(rows.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Assistir ao jogo: Jogo A_1",
      "Assistir ao jogo: Jogo B_2",
    ]);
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
