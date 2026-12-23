<!-- The gold-difference chart, which is also the scrubber, with its legend and the event list. -->
<script lang="ts">
  import { clock } from "../../replay/format";
  import type { GameEvent } from "../../replay/types";
  import { GoldChart } from "../shared/gold-chart";
  import { keyAction, type KeyAction } from "../shared/keys";
  import { MARK } from "../shared/marks";
  import type { Timeline } from "../shared/timeline";
  import { describe, goldSummary } from "../shared/words";
  import DragonIcon from "./DragonIcon.svelte";
  import EventList from "./EventList.svelte";

  interface Props {
    timeline: Timeline;
    t: number;
    focused: GameEvent | null;
    onseek: (t: number, event: GameEvent | null) => void;
    onhover: (event: GameEvent | null) => void;
    onshow: (event: GameEvent) => void;
    onaction: (action: KeyAction) => void;
  }
  let { timeline, t, focused, onseek, onhover, onshow, onaction }: Props = $props();

  let host: HTMLElement;
  let chart: GoldChart | undefined;

  $effect(() => {
    chart = new GoldChart(host, timeline, { seek: onseek, hover: onhover });
    return () => chart?.destroy();
  });
  $effect(() => chart?.setTime(t));

  const legend = $derived(Object.entries(MARK).filter(([type]) => timeline.objectives.has(type)));
  /** The dragons this game had, as they are drawn on the chart. */
  const elements = $derived([
    ...new Set(timeline.markers.filter((e) => e.event_type === "dragon").map((e) => e.subtype)),
  ]);

  function onkeydown(e: KeyboardEvent) {
    const action = keyAction("gold", e);
    if (!action) return;
    e.preventDefault();
    onaction(action);
  }
</script>

<section class="timeline" aria-labelledby="gold-title">
  <div class="tl-head">
    <h2 id="gold-title">
      Vantagem de ouro
      <span class="tl-hint">
        (acima {timeline.teamName("blue")}, abaixo {timeline.teamName("red")})
      </span>
    </h2>
    <p class="ev-readout">
      {focused ? `${clock(focused.t)} · ${describe(timeline, focused)}` : ""}
    </p>
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    bind:this={host}
    class="gold"
    tabindex="0"
    role="group"
    aria-roledescription="gráfico"
    aria-label="Vantagem de ouro por minuto"
    aria-describedby="gold-help gold-sum"
    {onkeydown}
  ></div>
  <p class="visually-hidden" id="gold-help">
    Espaço assiste ou pausa; setas vão ao evento anterior ou seguinte; Home e End, ao início e ao
    fim.
  </p>
  <p class="visually-hidden" id="gold-sum">{goldSummary(timeline)}</p>
  <div class="tl-foot">
    <ul class="legend" aria-label="Legenda">
      {#each legend as [type, mark] (type)}
        <li>
          {#if type === "dragon"}
            {#each elements as subtype (subtype)}<DragonIcon {subtype} />{/each}
          {:else}
            <span aria-hidden="true" style:color={mark.color}>{mark.glyph}</span>
          {/if}
          {mark.name}
        </li>
      {/each}
    </ul>
    <EventList {timeline} {t} {onshow} />
  </div>
</section>

<style>
  .timeline {
    position: relative;
    padding: 12px 20px 10px;
    background: var(--color-panel);
    border: 1px solid var(--color-gold-4);
  }
  /* The event readout has its own slot on one line, empty or not, so naming an event never pushes
     the chart down. */
  .tl-head {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 2px 16px;
  }
  h2 {
    margin: 0 0 2px;
    font: 700 16px/1.3 var(--font-ui);
    color: var(--color-gold-2);
  }
  .tl-hint {
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--color-ink-2);
  }
  .ev-readout {
    height: 1.4em;
    margin: 2px 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: end;
    font: 600 14px/1.4 var(--font-ui);
    color: var(--color-gold-1);
  }
  .gold {
    width: 100%;
    height: 166px;
    cursor: ew-resize;
    user-select: none;
    touch-action: pan-y;
  }
  /* Legend and the event list share one row, so the map gets the height. */
  .tl-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 18px;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    margin: 2px 0;
    padding: 0;
    list-style: none;
    font: 600 13px/1.4 var(--font-ui);
    color: var(--color-ink-2);
  }
  .legend li {
    display: flex;
    align-items: baseline;
    gap: 3px;
  }
  .legend :global(svg) {
    align-self: center;
  }
  @media (max-width: 760px) {
    .tl-head {
      grid-template-columns: minmax(0, 1fr);
    }
    .ev-readout {
      text-align: start;
    }
  }
  @media (min-width: 761px) {
    .timeline {
      grid-area: tl;
    }
  }
  @media (min-width: 1280px) {
    .tl-foot {
      flex-wrap: nowrap;
      justify-content: space-between;
    }
  }
</style>
