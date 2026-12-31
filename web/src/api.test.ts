import { describe, expect, it } from "vitest";
import { parseAskResponse } from "./answer";
import { ask, fetchReplay, fetchStatus } from "./api";

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function fakeFetch(...responses: (Response | Error)[]) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fn = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetch: fn as typeof fetch, calls };
}

const OK = {
  answer: "Disamis, com 7 first bloods.",
  items: [{ label: "Disamis", value: "7" }],
  assumptions: ["Considerei os playoffs."],
  data: { columns: ["player", "first_bloods"], rows: [["Disamis", 7]] },
  notes: [],
  chart: null,
  heatMap: null,
  games: null,
  share: null,
};

describe("ask", () => {
  it("posts the question as JSON, without credentials, and returns the answer", async () => {
    const { fetch, calls } = fakeFetch(json(200, OK));

    const outcome = await ask("Quem?", { baseUrl: "https://api.example", fetch });

    expect(outcome).toEqual({ ok: true, question: "Quem?", response: OK });
    expect(calls[0]!.url).toBe("https://api.example/api/ask");
    expect(calls[0]!.init?.method).toBe("POST");
    expect(calls[0]!.init?.credentials).toBe("omit");
    expect(calls[0]!.init?.body).toBe(JSON.stringify({ question: "Quem?", language: "pt-BR" }));
  });

  it("returns the API's error with its message and Retry-After", async () => {
    const { fetch } = fakeFetch(
      json(429, { error: "RATE_LIMITED", message: "Muitas perguntas." }, { "Retry-After": "42" }),
    );

    const outcome = await ask("Oi", { baseUrl: "", fetch });

    expect(outcome).toEqual({
      ok: false,
      error: {
        kind: "api",
        code: "RATE_LIMITED",
        message: "Muitas perguntas.",
        status: 429,
        retryAfterSeconds: 42,
      },
    });
  });

  it("treats a page that is not the API (Render's proxy) as a network problem", async () => {
    const { fetch } = fakeFetch(
      new Response("<html>Bad gateway</html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      }),
    );

    const outcome = await ask("Oi", { baseUrl: "", fetch });

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.error.kind).toBe("network");
      expect(outcome.error.code).toBe("NETWORK");
      expect(outcome.error.status).toBe(502);
    }
  });

  it("refuses a 200 whose body does not have the expected shape", async () => {
    for (const body of [
      { answer: 1 },
      { answer: "x", data: { columns: "a", rows: [] } },
      "texto",
    ]) {
      const { fetch } = fakeFetch(json(200, body));
      const outcome = await ask("Oi", { baseUrl: "", fetch });
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) expect(outcome.error.code).toBe("BAD_RESPONSE");
    }
  });
});

describe("parseAskResponse", () => {
  it("keeps only well-formed items and ignores a SQL field", () => {
    const parsed = parseAskResponse({
      answer: "a",
      sql: "SELECT 1",
      items: [{ label: "x", value: "1" }, { label: 2 }, "y", null],
    });

    expect(parsed?.items).toEqual([{ label: "x", value: "1" }]);
    expect(parsed).not.toHaveProperty("sql");
  });

  const data = {
    columns: ["Time", "Títulos"],
    rows: [
      ["paiN", 2],
      ["LOUD", 3],
    ],
  };

  it("keeps a heat map only if it is a whole grid of counts", () => {
    const parsed = (heatMap: unknown) => parseAskResponse({ answer: "a", data, heatMap })?.heatMap;
    expect(parsed({ size: 2, cells: [1, 0, 0, 2] })).toEqual({ size: 2, cells: [1, 0, 0, 2] });
    expect(parsed({ size: 2, cells: [1, 0, 0] })).toBeNull();
    expect(parsed({ size: 2, cells: [1, 0, 0, -1] })).toBeNull();
    expect(parsed({ size: 1, cells: [0] })).toBeNull();
    expect(parsed({ size: 100_000, cells: [] })).toBeNull();
  });

  it("keeps a chart only if it fits the rows", () => {
    const chart = { type: "bar", x: "Time", y: ["Títulos"], series: null };
    const parsed = (c: unknown) => parseAskResponse({ answer: "a", data, chart: c })?.chart;

    expect(parsed(chart)).toEqual(chart);
    expect(parsed({ ...chart, type: "radar" })).toBeNull();
    expect(parsed({ ...chart, x: "Visite evil.example" })).toBeNull();
    expect(parsed({ ...chart, y: [] })).toBeNull();
    expect(parsed({ ...chart, type: "line", series: "Ano" })).toBeNull();
  });
});

describe("games in an answer", () => {
  const data = { columns: ["Jogador", "Jogo"], rows: [["Tutsz", "LOLTMNT01_1"]] };
  const game = { id: "LOLTMNT01_1", label: "FURIA x LØS", t: 448, vod: true };

  it("keeps them only if they fit the rows", () => {
    const parsed = (rows: unknown, column = "Jogo") =>
      parseAskResponse({ answer: "a", data, games: { column, rows } })?.games;

    expect(parsed([game])).toEqual({ column: "Jogo", rows: [game] });
    expect(parsed([{ ...game, id: "../../etc" }])).toBeNull();
    expect(parsed([{ ...game, t: -1 }])).toBeNull();
    expect(parsed([game, game])).toBeNull();
    expect(parsed([game], "Outra")).toBeNull();
  });
});

describe("fetchReplay", () => {
  it("says why a replay did not come, and never puts a bad id in a URL", async () => {
    const { fetch, calls } = fakeFetch(
      json(404, { error: "NOT_FOUND", message: "Jogo não encontrado." }),
    );

    const missing = await fetchReplay("LOLTMNT01_1", { baseUrl: "", fetch });
    const bad = await fetchReplay("../ask", { baseUrl: "", fetch });

    expect(missing).toMatchObject({ ok: false, error: { code: "NOT_FOUND", status: 404 } });
    expect(bad).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(calls).toHaveLength(1);
  });
});

describe("fetchStatus", () => {
  it("says starting while Render's proxy answers for a booting instance", async () => {
    const { fetch } = fakeFetch(new Response("Service Unavailable", { status: 503 }));
    expect(await fetchStatus({ baseUrl: "", fetch })).toBe("starting");
  });

  it("is ready when only the status checks are limited (another site may use them up)", async () => {
    const { fetch } = fakeFetch(json(429, { error: "RATE_LIMITED", message: "x" }));
    expect(await fetchStatus({ baseUrl: "", fetch })).toBe("ready");
  });
});
