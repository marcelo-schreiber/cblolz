import { afterEach, describe, expect, it, vi } from "vitest";
import type { CzReplay } from "./replay-element";
import type { GameEvent, Replay } from "./types";

// The map (WebGL) and the chart (canvas) have nothing to draw on here.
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

const { renderReplay } = await import("./view");

const BLUE = 1;
const RED = 2;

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

/** The replay's shadow root at the start of a game with these events. */
async function open(events: GameEvent[], { winner = "LOUD", t = 0 } = {}): Promise<ShadowRoot> {
  const replay: Replay = {
    game: {
      id: "G1",
      tournament: "CBLOL",
      round_name: null,
      game_in_series: 1,
      best_of: null,
      start_time_utc: "",
      duration_seconds: 1800,
      patch: null,
      blue_team_id: BLUE,
      red_team_id: RED,
      blue_team: "LOUD",
      red_team: "RED Canids",
      winner,
      vod_game_start: null,
      vod_url: null,
      ddragon_version: "16.1.1",
    },
    players: [],
    events,
    team_frames: [BLUE, RED].map((team_id) => ({ minute: 0, team_id, gold: 2500, gold_diff: 0 })),
    player_frames: [],
    item_purchases: [],
  };
  const view = renderReplay(replay, {
    id: "G1",
    label: "LOUD x RED Canids",
    t: t || null,
    vod: false,
  });
  document.body.append(view);
  const el = view.querySelector<CzReplay>("cz-replay")!;
  await el.updateComplete;
  return el.shadowRoot!;
}

const text = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();

afterEach(() => document.body.replaceChildren());

describe("objective counters", () => {
  it.each([
    ["no grubs", ["baron", "rift_herald"], ["barões", "arautos"], ["larva", "atakhan"]],
    ["grubs", ["baron", "void_grub"], ["barões", "larvas"], ["atakhan", "arauto"]],
    ["Atakhan", ["void_grub", "atakhan"], ["larvas", "atakhan"], ["arauto"]],
  ])("a game with %s shows only its own, from the start", async (_, types, shown, hidden) => {
    const root = await open(types.map((type) => event(type, RED)));

    // Wide bar and phone lines, both sides; the legend names each kind once, in the singular.
    for (const el of root.querySelectorAll(".stat, .mini > span")) {
      for (const word of shown) expect(text(el)).toContain(`0 ${word}`);
      for (const word of hidden) expect(text(el)).not.toContain(word);
    }
    expect(root.querySelectorAll(".stat, .mini > span")).toHaveLength(4);
    expect(root.querySelectorAll(".legend li")).toHaveLength(types.length);
    for (const word of hidden) expect(text(root.querySelector(".legend"))).not.toContain(word);
  });

  it("counts for the side that took it", async () => {
    const root = await open([event("atakhan", RED)], { t: 900 });

    expect(text(root.querySelector(".team.red .stat"))).toContain("1 atakhan");
    expect(text(root.querySelector(".team.blue .stat"))).toContain("0 atakhan");
  });
});

describe("winner mark", () => {
  it.each([
    ["LOUD", ".team.blue", ".team.red"],
    ["RED Canids", ".team.red", ".team.blue"],
  ])("%s has it from the start, the other side does not", async (winner, won, lost) => {
    const root = await open([], { winner });

    expect(text(root.querySelector(`${won} .side`))).toBe(`${winner}, Vitória`);
    expect(root.querySelector(`${lost} .won`)).toBeNull();
    expect(root.querySelector(".winner")).toBeNull();
  });
});

describe("dragon icons", () => {
  it("draws each element, and a neutral one when it is missing or unknown", async () => {
    const dragons = ["Infernal", "Elder", null, "Prismatic"];
    const root = await open(
      dragons.map((d) => event("dragon", BLUE, d)),
      { t: 900 },
    );
    const drakes = root.querySelector(".team.blue .drakes")!;
    const icons = [...drakes.querySelectorAll("svg")];
    const shapes = icons.map((i) => i.querySelector("path")!.getAttribute("d"));

    expect(icons.map((i) => i.getAttribute("class"))).toEqual([
      "drk d-Infernal",
      "drk d-Elder",
      "drk m-dragon",
      "drk m-dragon",
    ]);
    expect(new Set(shapes).size).toBe(3);
    expect(shapes[2]).toBe(shapes[3]);
    expect(text(drakes)).toBe(", dragões: Infernal, Ancião, elemento desconhecido, Prismatic");
  });
});
