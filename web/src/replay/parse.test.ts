import { describe, expect, it } from "vitest";
import { parseReplay, youtube } from "./parse";

const player = (i: number) => ({
  nickname: `P${i}`,
  side: i < 5 ? "blue" : "red",
  ddragon_key: "Aatrox",
  items: [3071, 0, "x"],
});

function replay(game: Record<string, unknown> = {}, players = [...Array(10).keys()].map(player)) {
  return {
    game: {
      id: "LOLTMNT01_1",
      duration_seconds: 1800,
      ddragon_version: "16.17.1",
      vod_game_start: "https://youtu.be/abc?t=100",
      vod_url: null,
      ...game,
    },
    players,
    events: [],
    team_frames: [{ minute: 0, team_id: 1, gold: 2500, gold_diff: 0 }],
    player_frames: [],
    item_purchases: [],
  };
}

describe("parseReplay", () => {
  it("keeps a well-formed replay and only real item ids", () => {
    const parsed = parseReplay(replay());

    expect(parsed?.game.vod_game_start).toBe("https://youtu.be/abc?t=100");
    expect(parsed?.players[0]!.items).toEqual([3071]);
  });

  it("turns anything that would build a strange URL into nothing", () => {
    const parsed = parseReplay(
      replay({ vod_game_start: "javascript:alert(1)", vod_url: "https://evil.example/v" }, [
        ...[...Array(9).keys()].map(player),
        { ...player(9), ddragon_key: "../../x" },
      ]),
    );

    expect(parsed?.game.vod_game_start).toBeNull();
    expect(parsed?.game.vod_url).toBeNull();
    expect(parsed?.players[9]!.ddragon_key).toBe("");
  });

  it.each([
    ["no game", { players: [] }],
    ["a bad version", replay({ ddragon_version: "../1" })],
    ["nine players", replay({}, [...Array(9).keys()].map(player))],
    ["no frames", { ...replay(), team_frames: [] }],
  ])("refuses %s", (_, body) => {
    expect(parseReplay(body)).toBeNull();
  });
});

describe("youtube", () => {
  it("keeps https YouTube links only", () => {
    expect(youtube("https://www.youtube.com/watch?v=x")).toBe("https://www.youtube.com/watch?v=x");
    expect(youtube("http://youtu.be/x")).toBeNull();
    expect(youtube("https://user@youtu.be/x")).toBeNull();
    expect(youtube("https://youtu.be.evil.example/x")).toBeNull();
    expect(youtube(7)).toBeNull();
  });
});
