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
      <div class="result-head">
        <h2 class="result-label" id="replay-title">Replay</h2>
        <button class="btn-ghost" type="button" data-back>Voltar à resposta</button>
      </div>
      <cz-replay .t=${start} .label=${game.label}></cz-replay>
    </section>`,
    holder,
  );
  return holder.firstElementChild as HTMLElement;
}
