// The addresses of the site, after / (Portuguese) or /en: ?q= a question, ?r= a shared answer, ?jogo= a replay (&t= a play of it,
// in seconds). What comes in one was written by anyone, so it is checked before use.
import * as v from "valibot";
import { GameId, type GameRef } from "./answer";
import { MAX_QUESTION_LENGTH } from "./config";
import { locale } from "./i18n";

/** The Worker's id of a shared answer (feedback/src/share.ts). */
export const ShareId = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{16}$/));

export interface Address {
  question?: string | null;
  shared?: string | null;
  game?: GameRef | null;
}

/** The start, in the page's language: each one has its own page. */
export const home = () => (locale.value === "en" ? "/en" : "/");

/** What the site does, in the page's language. */
export const aboutPage = () => (locale.value === "en" ? "/about" : "/sobre");

/** The link to a place: the replay if there is one, over whatever led to it. */
export function addressOf({ question, shared, game }: Address): URL {
  const url = new URL(home(), window.location.href);
  if (game) {
    url.searchParams.set("jogo", game.id);
    if (game.t !== null) url.searchParams.set("t", String(game.t));
  } else if (shared) url.searchParams.set("r", shared);
  else if (question) url.searchParams.set("q", question);
  return url;
}

/** Where the address of the page leads, with null for what it does not say. */
export function readAddress(): Required<Address> {
  const params = new URLSearchParams(window.location.search);
  const id = params.get("jogo");
  const t = params.get("t") ?? "";
  const shared = params.get("r");
  return {
    question: (params.get("q") ?? "").slice(0, MAX_QUESTION_LENGTH) || null,
    shared: v.is(ShareId, shared) ? shared : null,
    // Its name comes with the game.
    game: v.is(GameId, id)
      ? { id, label: "", t: /^\d{1,5}$/.test(t) ? Number(t) : null, vod: false }
      : null,
  };
}
