import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import page from "../index.html?raw";
import { start, type App, type AppOptions } from "./app";
import game from "./replay/game.fixture.json";

// The replay's map (WebGL) and chart (canvas) have nothing to draw on here.
const freed = vi.hoisted(() => vi.fn());
vi.mock("./replay/rift", () => ({
  PixiRift: class {
    ready = Promise.resolve();
    frame() {}
    resize() {}
    destroy = freed;
  },
}));
vi.mock("uplot", () => ({
  default: class {
    redraw() {}
    setSize() {}
    destroy() {}
  },
}));

type Reply = () => Response | Promise<Response>;

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

/**
 * A fake API: queued replies per path; the last status reply repeats. A status of "offline" fails
 * like a fetch blocked by CORS; statusDelayMs holds each status reply (a sleeping server).
 */
function fakeApi(statuses: string[], answers: Reply[], statusDelayMs = 0, replay?: unknown) {
  const asked: string[] = [];
  const replays: string[] = [];
  let statusCalls = 0;
  const fn = async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url), "http://site").pathname;
    if (path === "/api/status") {
      const status = statuses[Math.min(statusCalls++, statuses.length - 1)]!;
      if (statusDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, statusDelayMs));
      if (status === "offline") throw new TypeError("NetworkError");
      return json(200, { status });
    }
    if (path.startsWith("/api/games/")) {
      replays.push(path);
      if (replay) return json(200, replay);
      return json(404, { error: "NOT_FOUND", message: "Jogo não encontrado." });
    }
    asked.push(JSON.parse(String(init?.body)).question);
    const next = answers.shift();
    if (!next) throw new Error("unexpected question");
    return next();
  };
  return { fetch: fn as typeof fetch, asked, replays, statusCalls: () => statusCalls };
}

const ANSWER = {
  answer: "Houve 194 jogos.",
  items: [],
  assumptions: [],
  data: { columns: ["games"], rows: [[194]] },
  notes: [],
};

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const until = async (check: () => boolean, ms = 2000) => {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

let app: App | undefined;

beforeEach(() => {
  const parsed = new DOMParser().parseFromString(page, "text/html");
  parsed.querySelectorAll("script").forEach((script) => script.remove());
  document.body.replaceChildren(...parsed.body.childNodes);
  window.history.replaceState(null, "", "/");
  localStorage.clear();
});

afterEach(() => app?.stop());

function launch(api: ReturnType<typeof fakeApi>, extra: Partial<AppOptions> = {}) {
  app = start(document, {
    baseUrl: "",
    fetch: api.fetch,
    pollDelayMs: { starting: 1, offline: 1, unavailable: 1 },
    wakeTimeoutMs: 500,
    backgroundPollMs: 50,
    ...extra,
  });
  return app;
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("the status in the corner", () => {
  afterEach(() => setVisibility("visible"));

  it("says the server is waking up while the first check is slow", async () => {
    const api = fakeApi(["ready"], [], 80);
    const app = launch(api, { slowCheckMs: 20 });

    await until(() => $("#server-status").textContent === "Acordando");
    await until(() => app.status() === "ready");
    expect($("#server-status").textContent).toBe("Pronto");
  });

  it("says waking up, not offline, while it still checks, and offline once it gives up", async () => {
    const api = fakeApi(["offline"], []);
    const app = launch(api, { backgroundPollMs: 60 });

    await until(() => app.status() === "offline");
    expect($("#server-status").textContent).toBe("Acordando");
    await until(() => $("#server-status").textContent === "Sem conexão");
  });

  it("checks again while the page is visible, so ready stays true", async () => {
    const api = fakeApi(["ready", "starting", "ready"], []);
    const app = launch(api, { refreshMs: 20 });
    await until(() => app.status() === "ready");

    await until(() => api.statusCalls() >= 3);
    expect(app.status()).toBe("ready");
  });

  it("a hidden page stops checking and lets the server sleep", async () => {
    const api = fakeApi(["ready"], []);
    const app = launch(api, { refreshMs: 20 });
    await until(() => app.status() === "ready");
    setVisibility("hidden");
    const before = api.statusCalls();

    await new Promise((resolve) => setTimeout(resolve, 80));

    expect(api.statusCalls()).toBe(before);
    setVisibility("visible");
    await until(() => api.statusCalls() > before);
  });

  it("an old ready is checked again before asking", async () => {
    const api = fakeApi(["ready", "starting", "ready"], [() => json(200, ANSWER)]);
    const app = launch(api, { refreshMs: 40 });
    await until(() => app.status() === "ready");
    // Hidden: no refresh, so the ready gets old (the server may have gone back to sleep).
    setVisibility("hidden");
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(api.statusCalls()).toBe(1);

    await app.submit("Quantos jogos?");

    expect(api.statusCalls()).toBe(3);
    expect(api.asked).toEqual(["Quantos jogos?"]);
    expect($(".result-answer").textContent).toBe("Houve 194 jogos.");
  });
});

describe("the page", () => {
  it("asks a ready server and shows the answer", async () => {
    const api = fakeApi(["ready"], [() => json(200, ANSWER)]);
    const app = launch(api);
    await until(() => app.status() === "ready");
    expect($("#server-status").textContent).toBe("Pronto");

    $<HTMLTextAreaElement>("#question").value = "  Quantos jogos?  ";
    await app.submit($<HTMLTextAreaElement>("#question").value);

    expect(api.asked).toEqual(["Quantos jogos?"]);
    expect($("#result-band").hidden).toBe(false);
    expect($(".result-answer").textContent).toBe("Houve 194 jogos.");
    expect($("td").textContent).toBe("194");
    expect(new URL(window.location.href).searchParams.get("q")).toBe("Quantos jogos?");
    expect($<HTMLButtonElement>("#ask-button").disabled).toBe(false);
  });

  it("waits for a sleeping server to wake before asking", async () => {
    const api = fakeApi(["starting", "starting", "ready"], [() => json(200, ANSWER)]);
    const app = launch(api);

    await app.submit("Quantos jogos?");

    expect(api.statusCalls()).toBeGreaterThanOrEqual(3);
    expect(api.asked).toEqual(["Quantos jogos?"]);
    expect($(".result-answer").textContent).toBe("Houve 194 jogos.");
  });

  it("gives up on a server that never wakes, without asking", async () => {
    const api = fakeApi(["starting"], []);
    const app = launch(api);

    await app.submit("Quantos jogos?");

    expect(api.asked).toEqual([]);
    expect($(".result-error").textContent).toContain("não acordou a tempo");
  });

  it("asks anyway when the worker failed to start: the question retries it", async () => {
    const api = fakeApi(
      ["unavailable"],
      [
        () =>
          json(
            503,
            { error: "UNAVAILABLE", message: "Banco indisponível." },
            { "Retry-After": "5" },
          ),
      ],
    );
    const app = launch(api);
    await until(() => app.status() === "unavailable");

    await app.submit("Quantos jogos?");

    expect(api.asked).toEqual(["Quantos jogos?"]);
    expect($(".result-error").textContent).toContain("Banco indisponível.");
  });

  it("waits as long as the API asks after a 429, and sends nothing meanwhile", async () => {
    const api = fakeApi(
      ["ready"],
      [() => json(429, { error: "RATE_LIMITED", message: "Calma." }, { "Retry-After": "30" })],
    );
    const app = launch(api);
    await until(() => app.status() === "ready");

    await app.submit("Um?");
    await app.submit("Dois?");

    expect(api.asked).toEqual(["Um?"]);
    const button = $<HTMLButtonElement>("#ask-button");
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe("Aguarde 30 s");
    expect($<HTMLButtonElement>("[data-example]").disabled).toBe(true);
    expect($(".result-error").textContent).toContain("Muitas perguntas seguidas");
  });

  it("refuses an empty or too long question without calling the API", async () => {
    const api = fakeApi(["ready"], []);
    const app = launch(api);

    await app.submit("   ");
    expect($(".result-error").textContent).toContain("Escreva uma pergunta.");
    await app.submit("x".repeat(501));
    expect($(".result-error").textContent).toContain("até 500 caracteres");
    expect(api.asked).toEqual([]);
  });

  it("an example asks its question", async () => {
    const api = fakeApi(["ready"], [() => json(200, ANSWER)]);
    const app = launch(api);
    await until(() => app.status() === "ready");
    const example = $<HTMLButtonElement>("[data-example]");

    example.click();
    await until(() => api.asked.length === 1 && document.querySelector(".result-answer") !== null);

    expect(api.asked[0]).toBe(example.dataset.example);
    expect($<HTMLTextAreaElement>("#question").value).toBe(example.dataset.example);
  });

  it("a shared link fills the box but never asks by itself", async () => {
    window.history.replaceState(null, "", "/?q=Quem%20ganhou%3F");
    const api = fakeApi(["ready"], []);
    const app = launch(api);
    await until(() => app.status() === "ready");

    expect($<HTMLTextAreaElement>("#question").value).toBe("Quem ganhou?");
    expect($("#counter").textContent).toBe("12/500");
    expect(api.asked).toEqual([]);
  });
});

describe("a replay from an answer", () => {
  const GAME = "LOLTMNT01_472375";
  const PLAY = {
    answer: "Tutsz abriu o jogo aos 7:28.",
    items: [],
    assumptions: [],
    data: { columns: ["Jogador", "Jogo", "Segundo do lance"], rows: [["Tutsz", GAME, 448]] },
    notes: [],
    games: {
      column: "Jogo",
      rows: [{ id: GAME, label: "FURIA x LØS · CBLOL 2026 Split 2 Playoffs", t: 448, vod: true }],
    },
  };

  it("opens the game of the answer, and a game that does not load leads back to it", async () => {
    const api = fakeApi(["ready"], [() => json(200, PLAY)]);
    const app = launch(api);
    await until(() => app.status() === "ready");
    await app.submit("Primeiro abate da final?");

    const open = $<HTMLButtonElement>("[data-replay]");
    expect(open.textContent?.trim()).toBe("Assistir ao lance (7:28)");
    open.click();
    // The replay's screen opens at once, with the way back; the answer stays as it was behind it.
    expect($("#replay-screen").hidden).toBe(false);
    expect($("#replay-screen [data-back]")).not.toBeNull();
    expect($("#result .result-answer").textContent).toBe("Tutsz abriu o jogo aos 7:28.");
    await until(() => document.querySelector(".result-error") !== null);

    expect(api.replays).toEqual([`/api/games/${GAME}/replay`]);
    expect($(".result-error .result-title").textContent).toBe("Algo deu errado");
    $<HTMLButtonElement>("[data-back]").click();

    expect($("#replay-screen").hidden).toBe(true);
    expect($(".result-answer").textContent).toBe("Tutsz abriu o jogo aos 7:28.");
    expect(document.activeElement).toBe($("[data-replay]"));
  });

  it("shows the replay from just before the play, and frees it on the way back", async () => {
    const api = fakeApi(["ready"], [() => json(200, PLAY)], 0, game);
    const app = launch(api);
    await until(() => app.status() === "ready");
    await app.submit("Primeiro abate da final?");
    $<HTMLButtonElement>("[data-replay]").click();
    await until(() => document.querySelector(".replay") !== null);

    expect($("#replay-title").textContent).toBe(
      "Replay: FURIA x LØS · CBLOL 2026 Split 2 Playoffs",
    );
    expect($<HTMLInputElement>("#replay-screen input[type=range]").value).toBe("443");
    expect(document.activeElement).toBe($("#replay-screen [data-back]"));
    expect(freed).not.toHaveBeenCalled();

    $<HTMLButtonElement>("#replay-screen [data-back]").click();
    expect(freed).toHaveBeenCalledOnce();
    expect($("#replay-screen").childElementCount).toBe(0);
    expect(document.activeElement).toBe($("[data-replay]"));

    // And it opens again.
    $<HTMLButtonElement>("[data-replay]").click();
    await until(() => document.querySelector(".replay") !== null);
  });
});

describe("the questions this browser asked", () => {
  it("list the question while it is asked, and drop it if it fails", async () => {
    let answer: (response: Response) => void = () => {};
    const api = fakeApi(["ready"], [() => new Promise<Response>((done) => (answer = done))]);
    const app = launch(api);
    await until(() => app.status() === "ready");

    const asked = app.submit("Quantos jogos?");
    await until(() => api.asked.length === 1);
    // Already in place: the answer must not push the page when it comes.
    expect($("#examples").hidden).toBe(true);
    expect($("[data-history]").textContent?.trim()).toBe("Quantos jogos?");
    expect($<HTMLButtonElement>("[data-history]").disabled).toBe(true);

    answer(json(422, { error: "NO_VALID_SQL", message: "x" }));
    await asked;
    expect($("#examples").hidden).toBe(false);
    expect(document.querySelector("[data-history]")).toBeNull();
  });

  it("replace the examples, open without asking again, and can be erased", async () => {
    const api = fakeApi(["ready"], [() => json(200, ANSWER)]);
    const app = launch(api);
    await until(() => app.status() === "ready");
    expect($("#examples").hidden).toBe(false);
    expect($("#history").hidden).toBe(true);

    await app.submit("Quantos jogos?");

    expect($("#examples").hidden).toBe(true);
    expect($("#history").hidden).toBe(false);
    const saved = $<HTMLButtonElement>("[data-history]");
    expect(saved.textContent?.trim()).toBe("Quantos jogos?");

    $<HTMLTextAreaElement>("#question").value = "";
    saved.click();
    expect(api.asked).toEqual(["Quantos jogos?"]);
    expect($(".result-answer").textContent).toBe("Houve 194 jogos.");
    expect($(".result-saved")).not.toBeNull();
    expect($<HTMLTextAreaElement>("#question").value).toBe("Quantos jogos?");

    $<HTMLButtonElement>("#history-clear").click();
    expect($("#examples").hidden).toBe(false);
    expect($("#history").hidden).toBe(true);
    expect(localStorage.length).toBe(0);
  });
});

describe("feedback on an answer", () => {
  it("shows right/wrong under an answer and posts the verdict to the feedback Worker", async () => {
    const api = fakeApi(["ready"], [() => json(200, ANSWER)]);
    const posted: { url: string; body: unknown }[] = [];
    const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith("/feedback")) {
        posted.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        return new Response(null, { status: 204 });
      }
      return api.fetch(url, init);
    }) as typeof globalThis.fetch;
    const app = launch({ ...api, fetch }, { feedbackUrl: "https://w.example" });
    await until(() => app.status() === "ready");

    await app.submit("Quantos jogos?");
    $<HTMLButtonElement>('[data-verdict="right"]').click();
    await until(() => $(".feedback-status").textContent === "Obrigado.");

    expect(posted).toHaveLength(1);
    expect(posted[0]!.url).toBe("https://w.example/feedback");
    expect(posted[0]!.body).toMatchObject({
      verdict: "right",
      question: "Quantos jogos?",
      answer: ANSWER.answer,
    });
  });

  it("shows no feedback buttons without a feedback address, nor under an error", async () => {
    const api = fakeApi(
      ["ready"],
      [() => json(200, ANSWER), () => json(422, { error: "NO_VALID_SQL", message: "x" })],
    );
    const app = launch(api);
    await until(() => app.status() === "ready");

    await app.submit("Quantos jogos?");
    expect(document.querySelector(".feedback")).toBeNull();
    app.stop();

    const withFeedback = launch(
      fakeApi(["ready"], [() => json(422, { error: "NO_VALID_SQL", message: "x" })]),
      {
        feedbackUrl: "",
      },
    );
    await until(() => withFeedback.status() === "ready");
    await withFeedback.submit("Quantos jogos?");
    expect(document.querySelector(".result-error")).not.toBeNull();
    expect(document.querySelector(".feedback")).toBeNull();
  });
});
