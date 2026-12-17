// Checks the replay document before anything draws it. Text goes into the page only as text
// (lit-html escapes it); what becomes a URL is checked here: icon names, item ids and video links.
import type { Game, Player, Replay } from "./types";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isArray = (v: unknown): v is unknown[] => Array.isArray(v);

/** Data Dragon keys are letters and digits ("MonkeyKing", "KSante"). */
export const ICON_KEY = /^[A-Za-z0-9]{1,40}$/;

/** A YouTube link over https, or null: anything else never becomes a link. */
export function youtube(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url);
    const hosts = ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"];
    return u.protocol === "https:" && hosts.includes(u.hostname) && !u.username && !u.port
      ? u.toString()
      : null;
  } catch {
    return null;
  }
}

/** The replay, or null if the document is not one. */
export function parseReplay(body: unknown): Replay | null {
  if (!isObject(body) || !isObject(body.game)) return null;
  const parts = ["players", "events", "team_frames", "player_frames", "item_purchases"] as const;
  if (!parts.every((p) => isArray(body[p]))) return null;
  const game = body.game as unknown as Game;
  const players = (body.players as unknown[]).filter(isObject) as unknown as Player[];
  if (
    typeof game.id !== "string" ||
    typeof game.duration_seconds !== "number" ||
    typeof game.ddragon_version !== "string" ||
    !/^\d{1,2}\.\d{1,2}\.\d{1,2}$/.test(game.ddragon_version) ||
    game.duration_seconds <= 0 ||
    players.length !== 10 ||
    !players.every(
      (p) =>
        typeof p.nickname === "string" &&
        (p.side === "blue" || p.side === "red") &&
        typeof p.ddragon_key === "string" &&
        isArray(p.items),
    ) ||
    (body.team_frames as unknown[]).length === 0
  ) {
    return null;
  }
  return {
    game: {
      ...game,
      vod_game_start: youtube(game.vod_game_start),
      vod_url: youtube(game.vod_url),
    },
    players: players.map((p) => ({
      ...p,
      ddragon_key: ICON_KEY.test(p.ddragon_key) ? p.ddragon_key : "",
      items: p.items.filter((id) => Number.isInteger(id) && id > 0),
    })),
    events: body.events as Replay["events"],
    team_frames: body.team_frames as Replay["team_frames"],
    player_frames: body.player_frames as Replay["player_frames"],
    item_purchases: body.item_purchases as Replay["item_purchases"],
  };
}
