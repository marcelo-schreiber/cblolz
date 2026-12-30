// What a visitor sees and does in the replay. The map (WebGL) and the chart (canvas) have nothing to
// draw on here.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick } from "vue";
import game from "./game.fixture.json";
import type { GameEvent, Replay } from "./parse";

vi.mock("./rift", () => ({
  PixiRift: class {
    ready = Promise.resolve();
    frame() {}
    resize() {}
    destroy() {}
  },
}));
vi.mock("uplot", () => ({
  default: class {
    redraw() {}
    setSize() {}
    destroy() {}
  },
}));
const { default: ReplayView } = await import("./Replay.vue");
const { EVENTS, eventIcon } = await import("./event-icons");

const screen = document.body;
let close = () => {};

/** Opens the fixture (a real game) at a time, with changes to the game or other events. */
async function open(start = 0, change: Partial<Replay["game"]> = {}, events?: GameEvent[]) {
  const replay = structuredClone(game) as unknown as Replay;
  Object.assign(replay.game, change);
  if (events) replay.events = events;
  // A play opens 5 s before it.
  const t = start === 0 ? null : start + 5;
  const ref = { id: game.game.id, label: "LOUD x paiN Gaming", t, vod: false };
  const app = createApp(ReplayView, { replay, game: ref });
  app.mount(screen);
  close = () => app.unmount();
  await nextTick();
}

const $ = <E extends HTMLElement = HTMLElement>(selector: string): E => {
  const element = screen.querySelector<E>(selector);
  if (!element) throw new Error(`No ${selector}`);
  return element;
};
const text = (e: Element) => (e.textContent ?? "").replace(/\s+/g, " ").trim();
const words = (selector: string) => text($(selector));
const time = () => Number($<HTMLInputElement>("input[type=range]").value);

async function act(what: () => void) {
  what();
  await nextTick();
}
const click = (selector: string) => act(() => $(selector).click());
const press = (selector: string, key: string) =>
  act(() => $(selector).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));

afterEach(() => {
  close();
  close = () => {};
  vi.useRealTimers();
});

describe("the replay", () => {
  it("shows the game at the time it opens", async () => {
    await open(1500);

    expect(words(".clock")).toContain("25:00");
    expect(words(".team.blue .won")).toBe(", Vitória");
    expect(screen.querySelector(".team.red .won")).toBeNull();
    expect(screen.querySelectorAll(".card")).toHaveLength(10);
    expect(screen.querySelectorAll(".team.red .drakes img")).toHaveLength(2);
    expect(words(".feed")).toContain("Route");
    // Opened a few seconds before a play, it names the play.
    expect(words(".event")).toBe("A seguir 25:06 · LOUD: Torre externa (meio)");
  });

  it("moves with the slider's and the chart's keys, within the game", async () => {
    await open(600);

    await press("input[type=range]", "ArrowRight");
    expect(time()).toBe(660);
    await press("input[type=range]", "PageDown");
    expect(time()).toBe(360);
    await press(".gold", "End");
    expect(time()).toBe(2193);
    expect(words(".winner")).toBe("LOUD venceu");
    await press("input[type=range]", "ArrowRight");
    expect(time()).toBe(2193);
    await press(".gold", "Home");
    expect(time()).toBe(0);
    expect(words(".feed")).toContain("Nenhum abate ainda.");
  });

  it("jumps between events and says so once", async () => {
    await open();

    await click('[aria-label="Próximo evento"]');
    expect(time()).toBe(278);
    expect(words("[aria-live]")).toBe("4:38, paiN Gaming: TitaN abateu Wiz");
    await click('[aria-label="Evento anterior"]');
    expect(time()).toBe(278);

    await press("input[type=range]", "Home");
    expect(screen.querySelector(".event")).toBeNull();
  });

  it("goes to a kill of the feed and to an event of the list", async () => {
    await open(1500);

    await click(".feed li:nth-child(2) button");
    expect(words(".clock")).toContain("24:01");
    await click(".ev-list li:last-child button");
    expect(time()).toBe(278);
    expect($(".ev-list li:last-child button").getAttribute("aria-current")).toBe("true");
  });

  it("keeps what is still to come behind a button", async () => {
    await open(1500);
    const rows = () => screen.querySelectorAll(".feed .row").length;

    const happened = rows();
    await click(".feed .more");
    expect(rows()).toBeGreaterThan(happened);
    await click(".feed .more");
    expect(rows()).toBe(happened);
  });

  it("shows the draft in its order until the game starts, then the kills", async () => {
    await open();

    expect(words("[aria-pressed=true]")).toBe("Draft");
    const picks = [...screen.querySelectorAll(".pick")];
    expect(picks).toHaveLength(10);
    expect(picks.slice(0, 4).map((p) => p.classList.contains("blue"))).toEqual([
      true,
      false,
      false,
      true,
    ]);
    expect(text(picks[0]!)).toMatch(/^1\s*K.Sante, LOUD, Robo$/);
    expect(screen.querySelectorAll(".bans img")).toHaveLength(10);

    await click('[aria-label="Próximo evento"]');
    expect(words("[aria-pressed=true]")).toBe("Abates");
  });

  it("goes to the moment of a purchase", async () => {
    await open(1500);
    await click(".feed-tabs button:nth-child(3)");

    await click(".players .red:last-child");
    expect(words(".items .who")).toContain(game.players[9]!.nickname);
    expect(screen.querySelectorAll(".players [aria-pressed=true]")).toHaveLength(1);
    expect(screen.querySelectorAll(".bought .kept").length).toBeLessThanOrEqual(7);
    const first = game.item_purchases.find((p) => p.nickname === game.players[9]!.nickname)!;
    expect($(".stop:not(.later) img").title).toBe(first.item);
    await click(".stop");
    expect(time()).toBe(first.t);
    // The tab chosen stays, whatever the time.
    await press("input[type=range]", "Home");
    expect(words(".feed-tabs [aria-pressed=true]")).toBe("Itens");
  });

  it("plays at the chosen speed until paused, and stops when it leaves the page", async () => {
    vi.useFakeTimers({
      toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"],
    });
    await open(600);

    await click(".speed");
    expect(words(".speed")).toContain("60×");
    await click(".play");
    await act(() => vi.advanceTimersByTime(1000));
    expect(time()).toBeGreaterThan(655);
    expect(time()).toBeLessThanOrEqual(661);

    await click(".play");
    const paused = time();
    await act(() => vi.advanceTimersByTime(1000));
    expect(time()).toBe(paused);

    await click(".play");
    close();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("links to the broadcast at the time shown, or to the game's video", async () => {
    await open(60, { vod_game_start: "https://youtu.be/abc?t=100" });
    expect($<HTMLAnchorElement>(".vod").href).toBe("https://youtu.be/abc?t=160");
    close();

    // A start time that cannot be read never becomes "t=NaN".
    await open(60, { vod_game_start: "https://youtu.be/abc?t=soon" });
    expect($<HTMLAnchorElement>(".vod").href).toBe("https://youtu.be/abc?t=soon");
    close();

    await open(60, { vod_url: "https://youtu.be/xyz" });
    expect($<HTMLAnchorElement>(".vod").href).toBe("https://youtu.be/xyz");
  });

  it("shows names as text only", async () => {
    await open(0, { blue_team: "<img src=x onerror=alert(1)>" });
    expect(words(".team.blue .name")).toBe("<img src=x onerror=alert(1)>");
  });
});

const { blue_team_id: BLUE, red_team_id: RED } = game.game;

const event = (event_type: string, team_id: number, subtype: string | null = null): GameEvent => ({
  t: 600,
  event_type,
  subtype,
  team_id,
  killer: null,
  victim: null,
  assists: null,
  lane: null,
  x: null,
  y: null,
});

describe("the score", () => {
  it("counts for the side that took it, and only the objectives this game had", async () => {
    await open(900, {}, [event("atakhan", RED), event("void_grub", BLUE)]);

    expect(words(".team.red .stat")).toContain("1 atakhan");
    expect(words(".team.blue .stat")).toContain("0 atakhan");
    expect(words(".team.blue .stat")).toContain("1 larva");
    expect(words(".team.blue .stat")).not.toContain("arauto");
    expect(words(".legend")).toBe("larva atakhan");
  });
});

describe("League's icons", () => {
  const src = (selector: string) =>
    [...screen.querySelectorAll(selector)].map((i) => i.getAttribute("src"));

  it("shows each kind of event with its own, in the legend and in the list", async () => {
    const kinds = Object.keys(EVENTS);
    await open(
      0,
      {},
      kinds.map((kind) => event(kind, RED)),
    );

    const icons = kinds.map((kind) => eventIcon(kind));
    expect(new Set(icons).size).toBe(kinds.length);
    await click(".ev-list .more");
    expect(src(".ev-list img")).toEqual([...icons].reverse());
    // A kill is a tick on the chart, and so in its legend.
    expect(src(".legend img")).toEqual(icons.filter((icon) => icon !== eventIcon("kill")));
  });

  it("shows each dragon's element, and the plain dragon when it is missing or unknown", async () => {
    const elements = ["Infernal", "Mountain", "Ocean", "Cloud", "Hextech", "Chemtech", "Elder"];
    await open(
      900,
      {},
      [...elements, null, "Prismatic"].map((subtype) => event("dragon", BLUE, subtype)),
    );

    const icons = src(".team.blue .drakes img");
    expect(icons).toHaveLength(9);
    expect(new Set(icons).size).toBe(8);
    expect(icons.slice(7)).toEqual([eventIcon("dragon"), eventIcon("dragon")]);
    expect(words(".team.blue .drakes")).toBe(
      ", dragões: Infernal, Montanha, Oceano, Nuvem, Hextec, Quimtec, Ancião, elemento desconhecido, Prismatic",
    );
  });

  it("uses no text glyph as an icon", async () => {
    await open(1500);
    // Arrows, technical symbols, shapes, dingbats and emoji; "×" and "·" are punctuation.
    expect(screen.textContent).not.toMatch(
      /[\u2022\u2190-\u21ff\u2300-\u27bf\u2900-\u2bff\u{1f000}-\u{1faff}]/u,
    );
  });
});
