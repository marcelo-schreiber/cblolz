// One suite for the three versions of the replay: what a visitor sees and does must not depend on
// the framework. The map (WebGL) and the chart (canvas) have nothing to draw on here.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Replay } from "../replay/types";
import game from "./game.json";
import type { MountedReplay, MountReplay } from "./shared/port";

const fakeMap = vi.hoisted(() => () => ({
  PixiRift: class {
    ready = Promise.resolve();
    frame() {}
    resize() {}
    destroy() {}
    tokenAt = () => "Robo";
  },
}));
vi.mock("../replay/rift", fakeMap);
vi.mock("./shared/rift", fakeMap);
vi.mock("uplot", () => ({
  default: class {
    redraw() {}
    setSize() {}
    destroy() {}
  },
}));

const VERSIONS: [string, () => Promise<{ mountReplay: MountReplay }>][] = [
  ["lit", () => import("./lit/mount")],
  ["svelte", () => import("./svelte/mount")],
  ["vue", () => import("./vue/mount")],
];

let shown: MountedReplay;

async function open(
  load: () => Promise<{ mountReplay: MountReplay }>,
  start = 0,
  change: Partial<Replay["game"]> = {},
) {
  const { mountReplay } = await load();
  const replay = structuredClone(game) as unknown as Replay;
  Object.assign(replay.game, change);
  shown = await mountReplay(document.body, { replay, start, label: "LOUD x paiN Gaming" });
}

const $ = <E extends HTMLElement = HTMLElement>(selector: string): E => {
  const element = shown.root.querySelector<E>(selector);
  if (!element) throw new Error(`No ${selector}`);
  return element;
};
const words = (selector: string) => ($(selector).textContent ?? "").replace(/\s+/g, " ").trim();
const time = () => Number($<HTMLInputElement>("input[type=range]").value);

async function act(what: () => void) {
  what();
  await shown.settled();
}
const click = (selector: string) => act(() => $(selector).click());
const press = (selector: string, key: string) =>
  act(() => $(selector).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));

afterEach(() => {
  shown.destroy();
  vi.useRealTimers();
});

describe.each(VERSIONS)("replay in %s", (_name, load) => {
  it("shows the game at the time it opens", async () => {
    await open(load, 1500);

    expect(words(".clock")).toContain("25:00");
    expect(words(".team.blue .won")).toBe(", Vitória");
    expect(shown.root.querySelector(".team.red .won")).toBeNull();
    expect(shown.root.querySelectorAll(".card")).toHaveLength(10);
    expect(shown.root.querySelectorAll(".team.red .drakes svg")).toHaveLength(2);
    expect(words(".feed li")).toContain("Route");
    // Opened a few seconds before a play, it names the play.
    expect(words(".ev-readout")).toBe("25:06 · LOUD: Torre externa (meio)");
  });

  it("moves with the slider's and the chart's keys, within the game", async () => {
    await open(load, 600);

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
    await open(load);

    await click('[aria-label="Próximo evento"]');
    expect(time()).toBe(278);
    expect(words("[aria-live]")).toBe("4:38, paiN Gaming: TitaN abateu Wiz");
    await click('[aria-label="Evento anterior"]');
    expect(time()).toBe(278);

    await press("input[type=range]", "Home");
    expect(words(".ev-readout")).toBe("");
  });

  it("goes to a kill of the feed and to an event of the list", async () => {
    await open(load, 1500);

    await click(".feed button");
    expect(words(".clock")).toContain("24:01");
    await click(".ev-list li:first-child button");
    expect(time()).toBe(278);
    expect($(".ev-list li:first-child button").getAttribute("aria-current")).toBe("true");
  });

  it("closes the event list with Escape", async () => {
    await open(load);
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
    await open(load, 600);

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
    shown.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("names the champion under the pointer", async () => {
    await open(load);

    await act(() => $(".map").dispatchEvent(new PointerEvent("pointermove", { bubbles: true })));
    expect(words(".map-tip")).toBe("Robo (K'Sante, LOUD) · base azul");
    await act(() => $(".map").dispatchEvent(new PointerEvent("pointerleave")));
    expect(words(".map-tip")).toBe("");
  });

  it("links to the broadcast at the time shown, or to the game's video", async () => {
    await open(load, 60, { vod_game_start: "https://youtu.be/abc?t=100" });
    expect($<HTMLAnchorElement>(".vod").href).toBe("https://youtu.be/abc?t=160");
    shown.destroy();

    await open(load, 60, { vod_url: "https://youtu.be/xyz" });
    expect($<HTMLAnchorElement>(".vod").href).toBe("https://youtu.be/xyz");
  });

  it("shows names as text only", async () => {
    await open(load, 0, { blue_team: "<img src=x onerror=alert(1)>" });
    expect(words(".team.blue .name")).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("the ports against today's replay", () => {
  /** Everything the page, a screen reader or a tooltip says, in order, without spacing. */
  function everything(): string[] {
    // Invisible copies that only hold a width.
    for (const ghost of shown.root.querySelectorAll(".ghost")) ghost.remove();
    const page = [...shown.root.children].filter((e) => e.tagName !== "STYLE");
    const names = ["aria-label", "aria-valuetext", "aria-current", "title", "alt", "href", "role"];
    return [
      page
        .map((e) => e.textContent)
        .join("")
        .replace(/\s+/g, ""),
      ...names.flatMap((name) =>
        [...shown.root.querySelectorAll(`[${name}]`)].map(
          (e) => `${name}: ${e.getAttribute(name)}`,
        ),
      ),
    ];
  }

  it.each([0, 278, 1000, 1500, 2193])("say the same at %i s", async (t) => {
    const said: string[][] = [];
    for (const [, load] of VERSIONS) {
      await open(load, t);
      said.push(everything());
      shown.destroy();
    }
    expect(said[1]).toEqual(said[0]);
    expect(said[2]).toEqual(said[0]);
  });
});
