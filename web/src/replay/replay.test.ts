// What a visitor sees and does in the replay. The map (WebGL) and the chart (canvas) have nothing to
// draw on here.
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import game from "./game.fixture.json";
import type { GameEvent, Replay } from "./types";

vi.mock("./rift", () => ({
  PixiRift: class {
    ready = Promise.resolve();
    frame() {}
    resize() {}
    destroy() {}
    tokenAt = () => "Robo";
  },
}));
vi.mock("uplot", () => ({
  default: class {
    redraw() {}
    setSize() {}
    destroy() {}
  },
}));
const { mountReplay } = await import("./view");
const { EVENTS, eventIcon } = await import("./event-icons");

const screen = document.body;
let close = () => {};

/** Opens the fixture (a real game) at a time, with changes to the game or other events. */
async function open(start = 0, change: Partial<Replay["game"]> = {}, events?: GameEvent[]) {
  const replay = structuredClone(game) as unknown as Replay;
  Object.assign(replay.game, change);
  if (events) replay.events = events;
  close = mountReplay(screen, replay, {
    id: replay.game.id,
    label: "LOUD x paiN Gaming",
    // A play opens 5 s before it.
    t: start === 0 ? null : start + 5,
    vod: false,
  });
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
    expect(words(".feed li")).toContain("Route");
    // Opened a few seconds before a play, it names the play.
    expect(words(".ev-readout")).toBe("25:06 · LOUD: Torre externa (meio)");
  });

  it("marks the red side's win on its own name", async () => {
    await open(0, { winner: game.game.red_team });

    expect(words(".team.red .side")).toBe("paiN Gaming, Vitória");
    expect(screen.querySelector(".team.blue .won")).toBeNull();
    expect(screen.querySelector(".winner")).toBeNull();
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
    expect(words(".feed")).toBe("Nenhum abate ainda.");
  });

  it("jumps between events and says so once", async () => {
    await open();

    await click('[aria-label="Próximo evento"]');
    expect(time()).toBe(278);
    expect(words("[aria-live]")).toBe("4:38, paiN Gaming: TitaN abateu Wiz");
    await click('[aria-label="Evento anterior"]');
    expect(time()).toBe(278);

    await press("input[type=range]", "Home");
    expect(words(".ev-readout")).toBe("");
  });

  it("goes to a kill of the feed and to an event of the list", async () => {
    await open(1500);

    await click(".feed button");
    expect(words(".clock")).toContain("24:01");
    await click(".ev-list li:first-child button");
    expect(time()).toBe(278);
    expect($(".ev-list li:first-child button").getAttribute("aria-current")).toBe("true");
  });

  it("closes the event list with Escape", async () => {
    await open();
    const list = $<HTMLDetailsElement>(".events");

    await act(() => (list.open = true));
    await act(() => list.dispatchEvent(new Event("toggle")));
    await press(".events button", "Escape");
    expect(list.open).toBe(false);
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

  it("names the champion under the pointer", async () => {
    await open();

    await act(() => $(".map").dispatchEvent(new PointerEvent("pointermove", { bubbles: true })));
    expect(words(".map-tip")).toBe("Robo (K'Sante, LOUD) · base azul");
    await act(() => $(".map").dispatchEvent(new PointerEvent("pointerleave")));
    expect(words(".map-tip")).toBe("");
  });

  it("links to the broadcast at the time shown, or to the game's video", async () => {
    await open(60, { vod_game_start: "https://youtu.be/abc?t=100" });
    expect($<HTMLAnchorElement>(".vod").href).toBe("https://youtu.be/abc?t=160");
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
  team: null,
  team_id,
  killer: null,
  victim: null,
  assists: null,
  lane: null,
  first_blood: false,
  bounty_gold: null,
  shutdown_gold: null,
  x: null,
  y: null,
});

describe("objective counters", () => {
  it.each([
    ["no grubs", ["baron", "rift_herald"], ["barões", "arautos"], ["larva", "atakhan"]],
    ["grubs", ["baron", "void_grub"], ["barões", "larvas"], ["atakhan", "arauto"]],
    ["Atakhan", ["void_grub", "atakhan"], ["larvas", "atakhan"], ["arauto"]],
  ])("a game with %s shows only its own, from the start", async (_, types, shown, hidden) => {
    await open(
      0,
      {},
      types.map((type) => event(type, RED)),
    );

    // Wide bar and phone lines, both sides; the legend names each kind once, in the singular.
    const counters = [...screen.querySelectorAll(".stat, .mini > span")].map(text);
    expect(counters).toHaveLength(4);
    for (const line of counters) {
      for (const word of shown) expect(line).toContain(`0 ${word}`);
      for (const word of hidden) expect(line).not.toContain(word);
    }
    expect(screen.querySelectorAll(".legend li")).toHaveLength(types.length);
    for (const word of hidden) expect(words(".legend")).not.toContain(word);
  });

  it("counts for the side that took it", async () => {
    await open(900, {}, [event("atakhan", RED)]);

    expect(words(".team.red .stat")).toContain("1 atakhan");
    expect(words(".team.blue .stat")).toContain("0 atakhan");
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

    expect(src(".legend img")).toEqual(kinds.map((kind) => eventIcon(kind)));
    expect(src(".ev-list img")).toEqual(src(".legend img"));
    expect(new Set(src(".legend img")).size).toBe(kinds.length);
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
