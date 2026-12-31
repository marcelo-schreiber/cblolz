import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, nextTick, type App as VueApp } from "vue";
import { renderToString } from "vue/server-renderer";
import game from "../replay/game.fixture.json";
import App from "./App.vue";
import { locale } from "../i18n";
import { addressOf } from "../links";
import { EXAMPLES } from "./examples";
import type { PageOptions } from "./use-asking";

// The replay's map (WebGL) and chart (canvas) have nothing to draw on here.
const freed = vi.hoisted(() => vi.fn());
vi.mock("../replay/rift", () => ({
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
  const previous: unknown[] = [];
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
    const body = JSON.parse(String(init?.body));
    asked.push(body.question);
    previous.push(body.previous);
    const next = answers.shift();
    if (!next) throw new Error("unexpected question");
    return next();
  };
  return { fetch: fn as typeof fetch, asked, previous, replays, statusCalls: () => statusCalls };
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

let app: VueApp | undefined;
/** As vite.config.ts writes it into index.html. */
const html = await renderToString(createSSRApp(App, { options: { baseUrl: "" } }));

beforeEach(() => {
  document.body.innerHTML = `<div id="app">${html}</div>`;
  window.history.replaceState(null, "", "/");
  localStorage.clear();
});

afterEach(() => {
  app?.unmount();
  app = undefined;
});

/** Opens the page as main.ts does, over the HTML the build wrote. */
function launch(api: Pick<ReturnType<typeof fakeApi>, "fetch">, extra: Partial<PageOptions> = {}) {
  const options: PageOptions = {
    baseUrl: "",
    fetch: api.fetch,
    pollDelayMs: { starting: 1, offline: 1, unavailable: 1 },
    wakeTimeoutMs: 500,
    backgroundPollMs: 50,
    ...extra,
  };
  app = createSSRApp(App, { options });
  app.mount("#app");
}

const status = () => $("#server-status").textContent;
const ready = () => until(() => status() === "Pronto");

/** Types in a box, sends it and waits for what comes back. */
async function send(box: "question" | "follow-up", question: string) {
  const field = $<HTMLTextAreaElement>(`#${box}`);
  field.value = question;
  field.dispatchEvent(new Event("input"));
  await nextTick();
  $<HTMLFormElement>(`#${box}-form`).requestSubmit();
  await nextTick();
  await until(() => $("#question-button").textContent?.trim() !== "Perguntando…");
}
/** A new conversation, from the start. */
const ask = async (question: string) => {
  if (document.querySelector("[data-new]")) {
    await click("[data-new]");
    await until(atStart);
  }
  await send("question", question);
};
const follow = (question: string) => send("follow-up", question);

const atStart = () =>
  !$(".hero").hidden &&
  document.querySelector("#conversation") === null &&
  document.querySelector("#replay-screen") === null;
/** Every question on screen, as typed, and every answer. */
const said = () => [...document.querySelectorAll(".said")].map((e) => e.textContent);
const answers = () => [...document.querySelectorAll(".result-answer")].map((e) => e.textContent);

/** Closes the page and opens it again at the same address, as a reload does. */
function reload(api: Parameters<typeof launch>[0], extra: Partial<PageOptions> = {}) {
  app!.unmount();
  document.body.innerHTML = `<div id="app">${html}</div>`;
  launch(api, extra);
}

async function click(selector: string) {
  $(selector).click();
  await nextTick();
  await nextTick();
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("the status in the corner", () => {
  afterEach(() => setVisibility("visible"));

  it("says the server is waking up while the first check is slow", async () => {
    const api = fakeApi(["ready"], [], 80);
    launch(api, { slowCheckMs: 20 });

    await until(() => status() === "Acordando");
    await ready();
  });

  it("a hidden page stops checking and lets the server sleep", async () => {
    const api = fakeApi(["ready"], []);
    launch(api, { refreshMs: 20 });
    await ready();
    setVisibility("hidden");
    const before = api.statusCalls();

    await new Promise((resolve) => setTimeout(resolve, 80));

    expect(api.statusCalls()).toBe(before);
    setVisibility("visible");
    await until(() => api.statusCalls() > before);
  });

  it("an old ready is checked again before asking", async () => {
    const api = fakeApi(["ready", "starting", "ready"], [() => json(200, ANSWER)]);
    launch(api, { refreshMs: 40 });
    await ready();
    // Hidden: no refresh, so the ready gets old (the server may have gone back to sleep).
    setVisibility("hidden");
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(api.statusCalls()).toBe(1);

    await ask("Quantos jogos?");

    expect(api.statusCalls()).toBe(3);
    expect(api.asked).toEqual(["Quantos jogos?"]);
    expect($(".result-answer").textContent).toBe("Houve 194 jogos.");
  });
});

describe("the page", () => {
  it("is in the HTML with its examples, for search engines, and takes it over as it is", async () => {
    expect(html).toContain("Pergunte sobre o CBLOL");
    expect(html).toContain("Quantos títulos cada time ganhou desde 2022?");
    // The CSP allows no inline style.
    expect(html).not.toContain("style=");

    const warn = vi.spyOn(console, "warn");
    const box = $<HTMLTextAreaElement>("#question");
    box.value = "Digitado antes";
    launch(fakeApi(["ready"], []));
    await ready();

    expect($("#question")).toBe(box);
    expect(box.value).toBe("Digitado antes");
    expect($(".ask-counter").textContent).toBe("14/500");
    expect(warn.mock.calls.filter(([message]) => /Vue warn/.test(message))).toEqual([]);
  });

  it("asks a ready server and shows the answer", async () => {
    const api = fakeApi(["ready"], [() => json(200, ANSWER)]);
    launch(api);
    await ready();

    await ask("  Quantos jogos?  ");

    expect(api.asked).toEqual(["Quantos jogos?"]);
    expect($(".hero").hidden).toBe(true);
    expect(said()).toEqual(["Quantos jogos?"]);
    expect($(".result-answer").textContent).toBe("Houve 194 jogos.");
    expect($("td").textContent).toBe("194");
    expect(new URL(window.location.href).searchParams.get("q")).toBe("Quantos jogos?");
    expect($<HTMLButtonElement>("#follow-up-button").disabled).toBe(false);
  });

  it("waits for a sleeping server to wake before asking", async () => {
    const api = fakeApi(["starting", "starting", "ready"], [() => json(200, ANSWER)]);
    launch(api);

    await ask("Quantos jogos?");

    expect(api.statusCalls()).toBeGreaterThanOrEqual(3);
    expect(api.asked).toEqual(["Quantos jogos?"]);
    expect($(".result-answer").textContent).toBe("Houve 194 jogos.");
  });

  it("waits as long as the API asks after a 429, and sends nothing meanwhile", async () => {
    const api = fakeApi(
      ["ready"],
      [() => json(429, { error: "RATE_LIMITED", message: "Calma." }, { "Retry-After": "30" })],
    );
    launch(api);
    await ready();

    await ask("Um?");
    await follow("Dois?");

    expect(api.asked).toEqual(["Um?"]);
    const button = $<HTMLButtonElement>("#follow-up-button");
    expect(button.disabled).toBe(true);
    expect(button.textContent?.trim()).toBe("Aguarde 30 s");
    expect($(".result-error").textContent).toContain("Muitas perguntas seguidas");
  });

  it("a shared link fills the box but never asks by itself", async () => {
    window.history.replaceState(null, "", "/?q=Quem%20ganhou%3F");
    const api = fakeApi(["ready"], []);
    launch(api);
    await ready();

    expect($<HTMLTextAreaElement>("#question").value).toBe("Quem ganhou?");
    expect($(".ask-counter").textContent).toBe("12/500");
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
    launch(api);
    await ready();
    await ask("Primeiro abate da final?");

    const open = $<HTMLButtonElement>("[data-replay]");
    expect(open.textContent?.trim()).toBe("Assistir ao lance (7:28)");
    await click("[data-replay]");
    // The replay's screen opens at once, with the way back; the answer stays as it was behind it.
    expect($("#replay-screen [data-back]")).not.toBeNull();
    expect($(".result-answer").textContent).toBe("Tutsz abriu o jogo aos 7:28.");
    await until(() => document.querySelector(".result-error") !== null);

    expect(api.replays).toEqual([`/api/games/${GAME}/replay`]);
    expect($(".result-error .result-title").textContent).toBe("Algo deu errado");
    await click("[data-back]");
    await until(() => document.querySelector("#replay-screen") === null);

    expect(document.querySelector("#replay-screen")).toBeNull();
    expect($(".page").hidden).toBe(false);
    expect($(".result-answer").textContent).toBe("Tutsz abriu o jogo aos 7:28.");
    expect(document.activeElement).toBe($("[data-replay]"));
  });

  it("shows the replay from just before the play, and frees it on the way back", async () => {
    const api = fakeApi(["ready"], [() => json(200, PLAY)], 0, game);
    launch(api);
    await ready();
    await ask("Primeiro abate da final?");
    await click("[data-replay]");
    await until(() => document.querySelector(".replay") !== null);

    expect($(".page").hidden).toBe(true);
    expect($("#replay-title").textContent).toBe(
      "Replay: FURIA x LØS · CBLOL 2026 Split 2 Playoffs",
    );
    expect($<HTMLInputElement>("#replay-screen input[type=range]").value).toBe("443");
    expect(document.activeElement).toBe($("#replay-screen [data-back]"));
    expect(freed).not.toHaveBeenCalled();

    await click("[data-back]");
    await until(() => document.querySelector("#replay-screen") === null);
    expect(freed).toHaveBeenCalledOnce();
    expect(document.querySelector("#replay-screen")).toBeNull();
    expect(document.activeElement).toBe($("[data-replay]"));

    // And it opens again.
    await click("[data-replay]");
    await until(() => document.querySelector(".replay") !== null);
  });
});

describe("links", () => {
  const ID = "abcdefgh_-123456";
  const SHARED = { question: "Quantos jogos?", response: { ...ANSWER, answer: "Houve 7." } };
  /** The feedback Worker next to the API: stores one answer and gives it back. */
  function withWorker(api: ReturnType<typeof fakeApi>, tokens: string[] = []) {
    const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      if (!String(url).startsWith("https://w.example/share")) return api.fetch(url, init);
      if (init?.method !== "POST") {
        return String(url).endsWith(ID)
          ? json(200, SHARED)
          : json(404, { error: "NOT_FOUND", message: "Esta resposta não existe." });
      }
      tokens.push(JSON.parse(String(init.body)).token);
      return json(201, { id: ID });
    }) as typeof globalThis.fetch;
    return { fetch };
  }
  const WORKER = { feedbackUrl: "https://w.example" };

  it("to an answer open it without asking, also after a reload, and lead back to the start", async () => {
    window.history.replaceState(null, "", `/?r=${ID}`);
    const api = fakeApi(["ready"], []);
    launch(withWorker(api), WORKER);
    await until(() => document.querySelector(".result-answer") !== null);

    expect($(".result-answer").textContent).toBe("Houve 7.");
    expect($(".result-saved").textContent).toContain("Pode estar errada");
    expect(said()).toEqual(["Quantos jogos?"]);
    expect(window.location.search).toBe(`?r=${ID}`);
    // Someone else's question is not on this visitor's list.
    expect(localStorage.length).toBe(0);

    reload(withWorker(api), WORKER);
    await until(() => document.querySelector(".result-answer") !== null);
    await click("[data-home]");
    await until(atStart);
    expect(window.location.search).toBe("");
    expect(api.asked).toEqual([]);
  });

  it("to an answer go on in a copy of the visitor's own", async () => {
    window.history.replaceState(null, "", `/?r=${ID}`);
    const api = fakeApi(["ready"], [() => json(200, { ...ANSWER, question: "E em 2023?" })]);
    launch(withWorker(api), WORKER);
    await until(() => document.querySelector(".result-answer") !== null);
    await ready();
    await follow("E em 2023?");

    expect(answers()).toEqual(["Houve 7.", "Houve 194 jogos."]);
    expect(api.previous[0]).toMatchObject([{ question: "Quantos jogos?" }]);
    expect(window.location.search).toBe(addressOf({ question: "Quantos jogos?" }).search);
    window.history.back();
    await until(() => window.location.search === `?r=${ID}`);
    await nextTick();
    expect(answers()).toEqual(["Houve 7."]);
  });

  it("to an answer that is gone say so", async () => {
    window.history.replaceState(null, "", "/?r=AAAAAAAAAAAAAAAA");
    launch(withWorker(fakeApi(["ready"], [])), WORKER);
    await until(() => document.querySelector(".result-error") !== null);

    expect($(".result-error").textContent).toContain("Esta resposta não existe.");
  });

  it("to a replay open it over the start, at its play", async () => {
    window.history.replaceState(null, "", "/?jogo=LOLTMNT01_191597&t=448");
    const api = fakeApi(["ready"], [], 0, game);
    launch(api);
    await until(() => document.querySelector(".replay") !== null);

    expect(api.replays).toEqual(["/api/games/LOLTMNT01_191597/replay"]);
    expect($("#replay-title").textContent).toBe("Replay: LOUD x paiN Gaming");
    expect($<HTMLInputElement>("#replay-screen input[type=range]").value).toBe("443");
    expect($("[data-back]").textContent).toContain("ao início");
    await click("[data-back]");
    await until(atStart);
    expect(window.location.search).toBe("");
  });

  it("with an id that is not one lead to the start", async () => {
    window.history.replaceState(null, "", "/?jogo=../../x&r=%3Cb%3E");
    const api = fakeApi(["ready"], [], 0, game);
    launch(api);
    await ready();

    expect(atStart()).toBe(true);
    expect(api.replays).toEqual([]);
  });

  it("are made from the API's signed answer and copied", async () => {
    const copied: string[] = [];
    vi.stubGlobal("navigator", {
      ...navigator,
      clipboard: { writeText: async (text: string) => void copied.push(text) },
    });
    const tokens: string[] = [];
    const api = fakeApi(["ready"], [() => json(200, { ...ANSWER, share: "body.signature" })]);
    launch(withWorker(api, tokens), WORKER);
    await ready();
    await ask("Quantos jogos?");

    $("[data-share]").click();
    await until(() => $("[data-share]").textContent?.trim() === "Link copiado");
    vi.unstubAllGlobals();

    expect(tokens).toEqual(["body.signature"]);
    expect(copied).toEqual([new URL(`/?r=${ID}`, window.location.href).href]);
  });
});

describe("the examples", () => {
  it.each(EXAMPLES["pt-BR"].map(([, question]) => question))(
    "%s opens at once",
    async (question) => {
      const api = fakeApi(["ready"], []);
      launch(api);
      await click(`[data-example="${question}"]`);
      await until(() => document.querySelector(".result-answer") !== null);

      expect($(".result-answer").textContent).not.toBe("");
      expect($(".result-saved").textContent).toContain("Resposta de");
      expect(window.location.search).toBe(addressOf({ question }).search);
      expect(api.asked).toEqual([]);
    },
  );

  it("open from their link too, and can still be asked again", async () => {
    const question = EXAMPLES["pt-BR"][0]![1];
    window.history.replaceState(null, "", addressOf({ question }));
    const api = fakeApi(["ready"], [() => json(200, ANSWER)]);
    launch(api);
    await until(() => document.querySelector(".result-answer") !== null);
    expect(api.asked).toEqual([]);
    await ready();

    await ask(question);
    expect(api.asked).toEqual([question]);
    expect(answers()).toEqual(["Houve 194 jogos."]);
  });
});

describe("the questions this browser asked", () => {
  it("replace the examples, open without asking again, and can be erased", async () => {
    const api = fakeApi(["ready"], [() => json(200, ANSWER)]);
    launch(api);
    await ready();
    expect($("#examples").hidden).toBe(false);
    expect($("#history").hidden).toBe(true);

    await ask("Quantos jogos?");

    expect($("#examples").hidden).toBe(true);
    await click("[data-home]");
    await until(atStart);
    expect($("#history").hidden).toBe(false);
    const saved = $<HTMLButtonElement>("[data-history]");
    expect(saved.textContent?.trim()).toBe("Quantos jogos?");

    await click("[data-history]");
    expect(api.asked).toEqual(["Quantos jogos?"]);
    expect($(".result-answer").textContent).toBe("Houve 194 jogos.");

    await click("[data-home]");
    await until(atStart);
    await click("#history-clear");
    // Whole conversations go: it asks first.
    expect(localStorage.length).toBe(1);
    await click("#history-clear");
    expect($("#examples").hidden).toBe(false);
    expect($("#history").hidden).toBe(true);
    expect(localStorage.length).toBe(0);
  });
});

describe("a conversation", () => {
  const FULL = "Quem mais matou em 2023?";
  const FIRST = {
    ...ANSWER,
    answer: "Os que mais mataram:",
    items: [
      { label: "TitaN", value: "398 abates" },
      { label: "Smiley", value: "368 abates" },
    ],
  };
  const TURN = {
    question: "Quem mais matou em 2024?",
    answer: "Os que mais mataram:\n1. TitaN: 398 abates\n2. Smiley: 368 abates",
  };
  /** Named in a sentence: the order is in the rows. */
  const RANKED = {
    ...ANSWER,
    answer: "Foram Bvoy e Route.",
    data: {
      columns: ["Jogador", "Abates"],
      rows: [
        ["Bvoy", 325],
        ["Route", 295],
      ],
    },
  };
  const reply = (answer: string) => () => json(200, { ...ANSWER, answer });

  it("keeps every answer on the page, also after a reload, and goes on from there", async () => {
    const api = fakeApi(
      ["ready"],
      [
        () => json(200, FIRST),
        () => json(200, { ...RANKED, question: FULL }),
        reply("Três."),
        reply("Outra."),
      ],
    );
    launch(api);
    await ready();
    expect(document.querySelector("#follow-up")).toBeNull();
    await ask(TURN.question);
    await follow("E em 2023?");

    expect(api.previous).toEqual([undefined, [TURN]]);
    expect(said()).toEqual([TURN.question, "E em 2023?"]);
    expect(answers()).toEqual([FIRST.answer, RANKED.answer]);
    expect($(".result-question").textContent).toContain(FULL);
    // The whole conversation is one place, with the address of its first question.
    expect(new URL(window.location.href).searchParams.get("q")).toBe(TURN.question);

    reload(api);
    await until(() => said().length === 2);
    expect(answers()).toEqual([FIRST.answer, RANKED.answer]);
    await ready();
    await follow("E o segundo?");
    const second = { question: FULL, answer: "Foram Bvoy e Route.\n1. Bvoy, 325\n2. Route, 295" };
    expect(api.previous[2]).toEqual([TURN, second]);
    expect(answers()).toHaveLength(3);

    // Back leaves the conversation, whole, and forward brings it back.
    window.history.back();
    await until(atStart);
    window.history.forward();
    await until(() => answers().length === 3);

    // A new question starts another one, and the list has both.
    await ask("Quantos jogos?");
    expect(api.previous[3]).toBeUndefined();
    expect(answers()).toEqual(["Outra."]);
    await click("[data-home]");
    await until(atStart);
    const list = [...document.querySelectorAll<HTMLElement>("[data-history]")];
    expect(list.map((e) => e.textContent?.trim())).toEqual([
      "Quantos jogos?",
      `${TURN.question}3 perguntas`,
    ]);
    list[1]!.click();
    await until(() => answers().length === 3);
    expect(api.asked).toHaveLength(4);
  });

  it("keeps its answers when a question fails, which waits in the box to be tried again", async () => {
    const api = fakeApi(
      ["ready"],
      [
        () => json(200, FIRST),
        () => json(503, { error: "BUSY", message: "Ocupado." }),
        () => json(200, { ...ANSWER, question: FULL }),
      ],
    );
    launch(api);
    await ready();
    await ask(TURN.question);
    await follow("E em 2023?");

    expect(answers()).toEqual([FIRST.answer]);
    expect(document.querySelector(".result-error")).not.toBeNull();
    expect($<HTMLTextAreaElement>("#follow-up").value).toBe("E em 2023?");
    await follow("E em 2023?");
    expect(api.previous.slice(1)).toEqual([[TURN], [TURN]]);
    expect(said()).toEqual([TURN.question, "E em 2023?"]);
    expect(document.querySelector(".result-error")).toBeNull();
  });

  it("goes on with an example from a refusal, which leaves nothing behind", async () => {
    const refusal = { ...ANSWER, answer: "Os dados não respondem.", data: null };
    const api = fakeApi(["ready"], [reply("Um."), () => json(200, refusal)]);
    launch(api);
    await ready();
    await ask("Um?");
    await follow("Qual a capital da França?");
    await click("#conversation [data-example]");
    await until(() => answers().length === 3);

    expect(answers().slice(0, 2)).toEqual(["Um.", "Os dados não respondem."]);
    expect(document.querySelector("#conversation [data-example]")).toBeNull();
    expect(api.asked).toHaveLength(2);
    reload(api);
    await until(() => answers().length === 3);
  });

  it("gets an answer that arrives after leaving it, without taking the screen", async () => {
    let answer!: (response: Response) => void;
    const api = fakeApi(["ready"], [reply("Um."), () => new Promise((done) => (answer = done))]);
    launch(api);
    await ready();
    await ask("Um?");
    const asking = follow("Dois?");
    await until(() => api.asked.length === 2);
    await click("[data-home]");
    await until(atStart);

    answer(reply("Dois.")());
    await asking;

    expect(atStart()).toBe(true);
    await click("[data-history]");
    expect(answers()).toEqual(["Um.", "Dois."]);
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
    launch({ ...api, fetch }, { feedbackUrl: "https://w.example" });
    await ready();

    await ask("Quantos jogos?");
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
});

describe("in English", () => {
  beforeEach(async () => {
    locale.value = "en";
    const page = await renderToString(createSSRApp(App, { options: { baseUrl: "" } }));
    document.body.innerHTML = `<div id="app">${page}</div>`;
    window.history.replaceState(null, "", "/en");
  });
  afterEach(() => {
    locale.value = "pt-BR";
  });

  it.each(EXAMPLES.en.map(([, question]) => question))("%s opens at once", async (question) => {
    const api = fakeApi(["ready"], []);
    launch(api);
    await click(`[data-example="${question}"]`);
    await until(() => document.querySelector(".result-answer") !== null);

    expect($(".result-saved").textContent).toContain("Answer from");
    expect(window.location.pathname + window.location.search).toBe(
      `/en${addressOf({ question }).search}`,
    );
    expect(api.asked).toEqual([]);
  });

  it("words the API's errors itself, as they come in Portuguese", async () => {
    const body = { error: "BUSY", message: "Servidor ocupado, tente de novo em alguns segundos." };
    launch(fakeApi(["ready"], [() => json(503, body)]));
    await until(() => status() === "Ready");
    $<HTMLTextAreaElement>("#question").value = "Who won in 2024?";
    $("#question").dispatchEvent(new Event("input"));
    await nextTick();
    $<HTMLFormElement>("#question-form").requestSubmit();
    await until(() => document.querySelector(".result-error") !== null);

    expect($(".result-message").textContent).toBe("Try again in a few seconds.");
  });
});
