// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { Replay } from "./types";
import game from "./game.fixture.json";
import { keyAction } from "./keys";
import { Timeline } from "./timeline";
import { championTip, describe as inWords, goldLead, vodAt, whereText, zoneOf } from "./words";

// uPlot reads the browser as soon as it loads; the functions tested here never draw.
vi.mock("uplot", () => ({ default: class {} }));
const { goldSplits, nearestMarker, touchIntent } = await import("./gold-chart");

const timeline = new Timeline(game as unknown as Replay);
const END = timeline.duration;

describe("the game at a time", () => {
  it("starts from nothing and ends with the players' final numbers", () => {
    expect([...timeline.kdaAt(0).values()]).toEqual(Array(10).fill({ k: 0, d: 0, a: 0 }));
    for (const p of timeline.players) {
      expect(timeline.kdaAt(END).get(p.nickname)).toEqual({
        k: p.kills,
        d: p.deaths,
        a: p.assists,
      });
      expect(timeline.itemsAt(p, END)).toEqual(p.items);
      expect(timeline.itemsAt(p, 0)).toEqual([]);
    }
  });

  it("interpolates gold and positions between the minutes", () => {
    const [from, to] = [timeline.goldDiffAt(20 * 60), timeline.goldDiffAt(21 * 60)];
    expect(timeline.goldDiffAt(20.5 * 60)).toBeCloseTo((from + to) / 2);
    expect(timeline.goldDiffAt(END + 999)).toBe(timeline.goldDiff.at(-1)!.diff);

    const x = (t: number) => timeline.playersAt(t)[0]!.x;
    expect(x(630)).toBeCloseTo((x(600) + x(660)) / 2);
  });

  it("shows a player as dead for the 12 s after a kill", () => {
    const kill = timeline.killsUntil(END)[0]!;
    const dead = (t: number) =>
      timeline.playersAt(t).find((p) => p.player.nickname === kill.victim)!.dead;
    expect([kill.t - 1, kill.t, kill.t + 11, kill.t + 12].map(dead)).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it("takes images from the game's patch, and Ornn's upgrades from 12.7 when it has none", () => {
    const image = (version: string, id: number) => {
      const replay = structuredClone(game) as unknown as Replay;
      replay.game.ddragon_version = version;
      return new Timeline(replay).itemImage(id).split("/cdn/")[1];
    };
    expect(image("12.5.1", 7003)).toBe("12.7.1/img/item/7003.png");
    expect(image("11.24.1", 7003)).toBe("12.7.1/img/item/7003.png");
    expect(image("12.5.1", 3031)).toBe("12.5.1/img/item/3031.png");
    expect(image("12.10.1", 7003)).toBe("12.10.1/img/item/7003.png");
    expect(image("16.1.1", 7003)).toBe("16.1.1/img/item/7003.png");
  });

  it("counts a death to monsters for neither side", () => {
    const replay = structuredClone(game) as unknown as Replay;
    const total = (r: Replay) => {
      const t = new Timeline(r);
      return t.tallyAt("blue", END).count("kill") + t.tallyAt("red", END).count("kill");
    };
    const before = total(replay);
    replay.events.find((e) => e.event_type === "kill")!.team_id = null;
    expect(total(replay)).toBe(before - 1);
  });
});

describe("moving between events", () => {
  it("visits every moment forwards, then backwards", () => {
    const moments = [...new Set(timeline.markers.map((e) => e.t))];
    const walk = (t: number, direction: 1 | -1) => {
      const seen: number[] = [];
      for (let e; (e = timeline.eventFrom(t, direction)); t = e.t) seen.push(e.t);
      return seen;
    };
    expect(walk(-1, 1)).toEqual(moments);
    expect(walk(END + 1, -1)).toEqual(moments.reverse());
  });

  it("leaves the browser's shortcuts alone", () => {
    const press = (key: string, more = {}) => ({ key, altKey: false, ...more }) as KeyboardEvent;
    expect(keyAction("gold", press("ArrowLeft"))).toBe("previous");
    expect(keyAction("slider", press("ArrowLeft"))).toEqual({ by: -60 });
    expect(keyAction("slider", press("ArrowLeft", { altKey: true }))).toBeNull();
    expect(keyAction("gold", press("a"))).toBeNull();
  });
});

describe("the gold chart", () => {
  const toX = (t: number) => t; // one pixel per second

  it("finds the marker near a spot, in its own side's strip", () => {
    const e = timeline.markers.find((m) => timeline.sideOf(m.team_id) === "blue")!;
    expect(nearestMarker(timeline, e.t + 5, "blue", toX)).toBe(e);
    expect(nearestMarker(timeline, e.t + 1, "red", toX)).not.toBe(e);
    expect(nearestMarker(timeline, 1, null, toX)).toBeNull();
  });

  it.each([
    [2, 3, "wait"],
    [2, 9, "scroll"],
    [9, 2, "scrub"],
    [-9, 2, "scrub"],
  ])("a touch that moved %i, %i means %s", (dx, dy, intent) => {
    expect(touchIntent(dx, dy)).toBe(intent);
  });

  it.each([
    [500, [-500, 0, 500]],
    [4400, [-4000, -2000, 0, 2000, 4000]],
  ])("labels a lead of %i", (max, splits) => {
    expect(goldSplits(max, max * 1.1)).toEqual(splits);
  });
});

describe("words", () => {
  it.each([
    [500, 500, "base azul"],
    [14500, 14500, "base vermelha"],
    [1500, 9000, "rota superior"],
    [9000, 1500, "rota inferior"],
    [7400, 7400, "rota do meio"],
    [10000, 5000, "rio"],
    [7500, 4000, "selva azul"],
    [11000, 7500, "selva vermelha"],
  ])("%i, %i is %s", (x, y, zone) => {
    expect(zoneOf(x, y)).toBe(zone);
  });

  it("names events, places and leads", () => {
    const [kill] = timeline.markers;
    expect(inWords(timeline, kill!)).toBe("paiN Gaming: TitaN abateu Wiz");
    expect(inWords(timeline, { ...kill!, killer: null })).toBe("paiN Gaming: execução abateu Wiz");
    expect(whereText(timeline, kill!.t)).toContain("Wiz morto");
    expect(championTip(timeline, "Robo", 0)).toBe("Robo (K'Sante, LOUD) · base azul");
    expect(championTip(timeline, null, 0)).toBe("");
    expect(goldLead(timeline, 0)).toBeNull();
    expect(goldLead(timeline, END)?.team).toBe("LOUD");
  });

  it("opens the broadcast at the game's time", () => {
    expect(vodAt("https://youtu.be/abc?t=100", 61.7)).toBe("https://youtu.be/abc?t=161");
    expect(vodAt("https://youtu.be/abc", 5)).toBe("https://youtu.be/abc?t=5");
  });
});
