// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { Replay } from "./parse";
import game from "./game.fixture.json";
import { Timeline } from "./timeline";

// uPlot reads the browser as soon as it loads; the functions tested here never draw.
vi.mock("uplot", () => ({ default: class {} }));
const { nearestMarker, touchIntent } = await import("./gold-chart");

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

  it("shows an item that changed without a purchase as it was bought", () => {
    const replay = structuredClone(game) as unknown as Replay;
    const player = replay.players[0]!;
    player.items = [3042]; // Muramana, bought as Manamune.
    replay.item_purchases = [
      { nickname: player.nickname, t: 600, item: "Manamune", item_id: 3004 },
    ];
    const changed = new Timeline(replay);
    expect(changed.itemsAt(player, 599)).toEqual([]);
    expect(changed.itemsAt(player, 600)).toEqual([3004]);
    expect(changed.itemsAt(player, END)).toEqual([3042]);
  });

  it("interpolates gold and positions between the minutes", () => {
    const [from, to] = [timeline.goldDiffAt(20 * 60), timeline.goldDiffAt(21 * 60)];
    expect(timeline.goldDiffAt(20.5 * 60)).toBeCloseTo((from + to) / 2);
    const between = 20.5 * 60;
    const [blue, red] = [timeline.tallyAt("blue", between), timeline.tallyAt("red", between)];
    expect(Math.abs(blue.gold - red.gold - timeline.goldDiffAt(between))).toBeLessThanOrEqual(1);
    expect(timeline.goldDiffAt(END + 999)).toBe(timeline.goldDiff.at(-1)!.diff);

    const x = (t: number) => timeline.playersAt(t)[0]!.x;
    expect(x(630)).toBeCloseTo((x(600) + x(660)) / 2);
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
});

describe("the gold chart", () => {
  const toX = (t: number) => t; // one pixel per second

  it("finds the marker near a spot, in its own side's strip", () => {
    const e = timeline.markers.find((m) => timeline.sideOf(m.team_id) === "blue")!;
    expect(nearestMarker(timeline, e.t + 5, "blue", toX)).toBe(e);
    expect(nearestMarker(timeline, e.t + 1, "red", toX)).not.toBe(e);
    expect(nearestMarker(timeline, 1, null, toX)).toBeNull();
  });

  it("tells a touch that scrolls the page from one that moves the time", () => {
    expect(touchIntent(2, 3)).toBe("wait");
    expect(touchIntent(2, 9)).toBe("scroll");
    expect(touchIntent(-9, 2)).toBe("scrub");
  });
});
