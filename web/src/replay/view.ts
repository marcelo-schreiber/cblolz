// The replay view, loaded only when someone opens a replay (it brings PixiJS along).
import { html, render } from "lit";
import type { GameRef } from "../api";
import { load } from "./state";
import type { Replay } from "./types";
import "./replay-element";

/** Seconds of the game shown before a play, so it is seen coming. */
const LEAD_IN = 5;

export function renderReplay(replay: Replay, game: GameRef): HTMLElement {
  load(replay);
  const start = game.t === null ? 0 : Math.max(0, game.t - LEAD_IN);
  const holder = document.createElement("div");
  render(
    html`<section class="replay-view" aria-labelledby="replay-title">
      <h1 class="visually-hidden" id="replay-title">Replay: ${game.label}</h1>
      <button class="replay-back-link" type="button" data-back>
        <span aria-hidden="true">←</span> Voltar à resposta
      </button>
      <cz-replay .t=${start} .label=${game.label}></cz-replay>
    </section>`,
    holder,
  );
  return holder.firstElementChild as HTMLElement;
}
