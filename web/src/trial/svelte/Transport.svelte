<!-- The controls: play, jump between events, the time slider, the speed and the way to the video.
     Fixed to the bottom edge on stacked layouts, with the clock and the lead. -->
<script lang="ts">
  import { clock, num, signedK } from "../../replay/format";
  import { keyAction, type KeyAction } from "../shared/keys";
  import type { Timeline } from "../shared/timeline";
  import { describe, goldLead, video } from "../shared/words";
  import Digits from "./Digits.svelte";
  import type { Playback } from "./playback.svelte";

  interface Props {
    timeline: Timeline;
    playback: Playback;
    spoken: string;
    onaction: (action: KeyAction) => void;
  }
  let { timeline, playback, spoken, onaction }: Props = $props();

  const t = $derived(playback.t);
  const lead = $derived(goldLead(timeline, t));
  const last = $derived(timeline.lastEvent(t));
  const vod = $derived(video(timeline, t));

  function onkeydown(e: KeyboardEvent) {
    const action = keyAction("slider", e);
    if (!action) return;
    e.preventDefault();
    onaction(action);
  }
</script>

<!-- In SVG: a bare ▶ next to "Assistir" read as a second play button. -->
{#snippet skip(path: string)}
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
    <path fill="currentColor" d={path} />
  </svg>
{/snippet}

<div class="transport" role="group" aria-label="Controles do replay">
  <p class="now" aria-hidden="true">
    <b><Digits text={clock(t)} /></b>
    <span>
      {#if lead}{lead.team} <Digits text={signedK(lead.by)} />{:else}ouro igual{/if}
    </span>
    {#if last}<span class="last">{clock(last.t)} {describe(timeline, last)}</span>{/if}
  </p>
  <div class="bar">
    <button class="play" onclick={() => playback.toggle()}>
      <span class={{ off: playback.playing }}><span aria-hidden="true">▶</span> Assistir</span>
      <span class={{ off: !playback.playing }}><span aria-hidden="true">❚❚</span> Pausar</span>
    </button>
    <button class="step" onclick={() => onaction("previous")} aria-label="Evento anterior">
      {@render skip("M14 2L6 8l8 6zM2 2h3v12H2z")}<span class="word">&nbsp;Evento</span>
    </button>
    <button class="step" onclick={() => onaction("next")} aria-label="Próximo evento">
      <span class="word">Evento&nbsp;</span>{@render skip("M2 2l8 6-8 6zM11 2h3v12h-3z")}
    </button>
    <input
      type="range"
      min="0"
      max={timeline.duration}
      step="1"
      value={Math.round(t)}
      aria-label="Tempo da partida"
      aria-valuetext="{clock(t)} de {clock(timeline.duration)}; {lead
        ? `${lead.team} na frente por ${num(Math.round(lead.by))} de ouro`
        : 'ouro igual'}"
      oninput={(e) => playback.seek(e.currentTarget.valueAsNumber)}
      {onkeydown}
    />
    <button
      class="speed"
      title="Velocidade: {playback.speed}× o tempo real (toque para mudar)"
      onclick={() => playback.cycleSpeed()}
    >
      <span class="word">Velocidade&nbsp;</span>{playback.speed}×
    </button>
    {#if vod}
      <a
        class="vod"
        href={vod.href}
        target="_blank"
        rel="noopener"
        title={vod.atMoment
          ? "Abre a transmissão neste momento; pausas no jogo podem deslocar alguns segundos"
          : "Abre o vídeo do jogo"}
      >
        YouTube <span aria-hidden="true">↗</span><span class="visually-hidden">
          {vod.atMoment ? "neste momento (abre em nova aba)" : "(vídeo do jogo, abre em nova aba)"}
        </span>
      </a>
    {/if}
  </div>
  <p class="visually-hidden" aria-live="polite">{spoken}</p>
</div>

<style>
  .transport {
    padding: 8px 10px;
    background: var(--color-panel);
    border: 1px solid var(--color-gold-4);
  }
  /* One line of fixed parts; only the last event, at its end, gives way. */
  .now {
    display: none;
    gap: 10px;
    margin: 0 0 6px;
    font: 600 14px/1.3 var(--font-ui);
    color: var(--color-ink-2);
    white-space: nowrap;
  }
  .now b {
    color: var(--color-hex);
  }
  .last {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--color-gold-1);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  button {
    padding: 8px 14px;
    font: 700 14px/1 var(--font-ui);
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--color-gold-1);
    background: #141b22;
    border: 1px solid var(--color-gold-3);
    cursor: pointer;
  }
  button:hover {
    background: var(--color-panel-raised);
  }
  /* Both labels share one cell, the other one invisible: the button is always as wide as the longer
     one, so switching never moves the bar. */
  .play {
    display: inline-grid;
    align-content: center;
    justify-content: center;
    white-space: nowrap;
    border-color: var(--color-hex);
  }
  .play > span {
    grid-area: 1 / 1;
    justify-self: center;
  }
  .play > .off {
    visibility: hidden;
  }
  svg {
    vertical-align: -2px;
  }
  input {
    flex: 1;
    min-width: 0;
    accent-color: var(--color-hex);
  }
  /* The way to the real broadcast: filled in the action color, the one solid control. */
  .vod {
    padding: 9px 16px;
    font: 700 14px/1 var(--font-ui);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    text-decoration: none;
    white-space: nowrap;
    color: var(--color-void);
    background: var(--color-hex);
    border: 1px solid var(--color-hex);
  }
  .vod:hover {
    background: var(--color-ink);
    border-color: var(--color-ink);
  }

  @media (max-width: 1279px) {
    .transport {
      position: fixed;
      inset: auto 0 0;
      z-index: 8;
      padding-bottom: max(8px, env(safe-area-inset-bottom));
      border-width: 1px 0 0;
    }
    .now {
      display: flex;
    }
    .bar {
      flex-wrap: wrap;
    }
    input {
      order: 1;
      flex-basis: 100%;
      height: 28px;
    }
  }
  /* One row of buttons on phones: the arrows keep their names for screen readers. */
  @media (max-width: 760px) {
    .word {
      display: none;
    }
    .bar {
      gap: 6px;
    }
    button,
    .vod {
      min-width: 44px;
      min-height: 44px;
      padding: 6px 9px;
      font-size: 13px;
      letter-spacing: 0.02em;
    }
    .play {
      flex: 1;
    }
    .vod {
      display: flex;
      align-items: center;
      gap: 6px;
    }
  }
  /* Short viewports (400% zoom, landscape phones): fixed bars would leave no room. */
  @media (max-height: 500px) {
    .transport {
      position: static;
    }
  }
  @media (min-width: 1280px) {
    .transport {
      grid-area: tr;
    }
  }
  @media (min-width: 1280px) and (min-height: 860px) {
    .transport {
      margin-bottom: -10px;
      border-bottom: 0;
    }
  }
</style>
