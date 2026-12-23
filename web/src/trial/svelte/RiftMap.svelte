<!-- The minimap with the champions (PixiJS); hover or tap names the nearest one. -->
<script lang="ts">
  import { clock } from "../../replay/format";
  import { revealMap } from "../shared/layout";
  import { PixiRift } from "../shared/rift";
  import type { Timeline } from "../shared/timeline";
  import { championTip, whereText } from "../shared/words";

  let { timeline, t }: { timeline: Timeline; t: number } = $props();

  let host: HTMLElement;
  let rift: PixiRift | undefined;
  let tip = $state("");

  const paint = () => rift?.frame(timeline.playersAt(t), timeline.markers, t);

  /** Scrolls to the map where it may be off screen. */
  export function reveal() {
    revealMap(host);
  }

  $effect(() => {
    rift = new PixiRift(host, timeline);
    void rift.ready.then(paint);
    // Pixi only follows the window: the map also changes size with the bars around it.
    const sizer = new ResizeObserver(() => {
      rift?.resize();
      paint();
    });
    sizer.observe(host);
    return () => {
      sizer.disconnect();
      rift?.destroy();
    };
  });
  $effect(() => void paint());

  function point(e: PointerEvent) {
    const box = host.getBoundingClientRect();
    const nickname = rift?.tokenAt(e.clientX - box.left, e.clientY - box.top) ?? null;
    tip = championTip(timeline, nickname, t);
  }
</script>

<div class="map-cell">
  <div class="map-box">
    {#if t >= timeline.duration}<p class="winner">{timeline.game.winner} venceu</p>{/if}
    <div
      bind:this={host}
      class="map"
      tabindex="-1"
      role="img"
      aria-label="Mapa aos {clock(t)}"
      aria-describedby="where"
      onpointermove={point}
      onpointerdown={point}
      onpointerleave={() => (tip = "")}
    ></div>
  </div>
  <p class="visually-hidden" id="where">{whereText(timeline, t)}</p>
  <p class="map-tip" aria-hidden="true">{tip}</p>
</div>

<style>
  .map-cell {
    display: grid;
    justify-items: center;
    align-content: start;
    gap: 6px;
  }
  .map-box {
    position: relative;
    display: grid;
    justify-items: center;
    width: 100%;
  }
  /* Stacked layouts: the map also fits the height left between the bars (--free, set by fitMap), so
     the whole map is visible during playback. */
  .map {
    width: max(200px, min(100%, 620px, var(--free, calc(100dvh - 350px))));
    aspect-ratio: 1;
    /* Or the canvas, still at its old size, would keep the box from shrinking. */
    min-height: 0;
    border: 1px solid var(--color-gold-4);
    background: #000;
    cursor: crosshair;
  }
  .map:focus {
    outline: none;
  }
  .map :global(canvas) {
    display: block;
  }
  /* Over the map, never above it: the end of the game must not push the map down. */
  .winner {
    position: absolute;
    top: 12px;
    z-index: 1;
    max-width: calc(100% - 24px);
    margin: 0;
    padding: 6px 14px;
    text-align: center;
    pointer-events: none;
    font: 700 18px/1.2 var(--font-display);
    color: var(--color-void);
    background: var(--color-gold-2);
  }
  .map-tip {
    width: 100%;
    height: 1.4em;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: 600 14px/1.4 var(--font-ui);
    color: var(--color-ink-2);
    text-align: center;
  }
  @media (min-width: 761px) {
    .map-cell {
      grid-area: map;
    }
  }
  @media (max-width: 480px) {
    .winner {
      font-size: 15px;
    }
  }
  @media (max-height: 500px) {
    .map {
      width: max(200px, min(100%, 420px, 100dvh - 40px));
    }
  }
  @media (min-width: 1280px) {
    .map {
      width: var(--map-size, 100%);
    }
  }
  @media (min-width: 1280px) and (min-height: 860px) {
    .map-cell {
      min-height: 0;
    }
  }
</style>
