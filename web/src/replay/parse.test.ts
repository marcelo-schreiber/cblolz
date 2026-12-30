import { describe, expect, it } from "vitest";
import game from "./game.fixture.json";
import { parseReplay } from "./parse";

/** A real game with changes, as the page would get it. */
const parse = (change: object = {}, player: object = {}) =>
  parseReplay({
    ...game,
    game: { ...game.game, ...change },
    players: [{ ...game.players[0], ...player }, ...game.players.slice(1)],
  });

describe("parseReplay", () => {
  it("reads a real game", () => {
    expect(parse()?.players.map((p) => p.items)).toEqual(game.players.map((p) => p.items));
  });

  it("reads a replay made before it had the draft", () => {
    expect(parse()?.draft).toHaveLength(20);
    const { draft: _, ...old } = game;
    expect(parseReplay(old)?.draft).toEqual([]);
  });

  it("lets nothing strange become a URL", () => {
    expect(parse({ ddragon_version: "../1" })).toBeNull();
    expect(parse({}, { items: ["../x"] })).toBeNull();
    expect(parse({}, { ddragon_key: "../../x" })?.players[0]!.ddragon_key).toBe("");

    const purchase = { ...game.item_purchases[0], item_id: "../x" };
    expect(parseReplay({ ...game, item_purchases: [purchase] })).toBeNull();

    const video = (url: unknown) => parse({ vod_url: url })?.game.vod_url;
    expect(video("https://www.youtube.com/watch?v=x")).toBe("https://www.youtube.com/watch?v=x");
    expect(video("https://youtu.be/x?t=1")).toBe("https://youtu.be/x?t=1");
    expect(video("http://youtu.be/x")).toBeNull();
    expect(video("https://www.youtube.com/redirect?q=https%3A%2F%2Fevil.example")).toBeNull();
    expect(video("https://user@youtu.be/x")).toBeNull();
    expect(video("https://youtu.be.evil.example/x")).toBeNull();
    expect(video("javascript:alert(1)")).toBeNull();
  });
});
