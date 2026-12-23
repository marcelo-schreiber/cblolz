<!-- The replay of one game: the score, the map between both rosters, the kills, the controls and the
     gold chart. This file owns the time and the layout; each part draws itself from them. -->
<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { clock } from "../../replay/format";
  import type { GameEvent } from "../../replay/types";
  import type { KeyAction } from "../shared/keys";
  import { fitMap, WIDE } from "../shared/layout";
  import type { Timeline } from "../shared/timeline";
  import { describe } from "../shared/words";
  import GoldTimeline from "./GoldTimeline.svelte";
  import KillFeed from "./KillFeed.svelte";
  import { Playback } from "./playback.svelte";
  import RiftMap from "./RiftMap.svelte";
  import Roster from "./Roster.svelte";
  import Scoreboard from "./Scoreboard.svelte";
  import Transport from "./Transport.svelte";

  interface Props {
    timeline: Timeline;
    start: number;
    label: string;
  }
  let { timeline, start, label }: Props = $props();

  // One replay per mount: the props never change after it.
  // svelte-ignore state_referenced_locally
  const playback = new Playback(timeline, start);
  const wide = new MediaQuery(WIDE);

  /** The event in focus: a hovered marker, or the one a jump, the feed or the list went to. Opened
      a few seconds before a play, it names the play. */
  let focused = $state.raw(
    // svelte-ignore state_referenced_locally
    timeline.markers.find((e) => e.t >= playback.t && e.t <= playback.t + 6) ?? null,
  );
  /** Polite announcement for explicit jumps only (never during playback or dragging). */
  let spoken = $state("");
  let map: RiftMap;

  function seek(t: number, event: GameEvent | null = null) {
    playback.seek(t);
    focused = event;
    if (event) spoken = `${clock(event.t)}, ${describe(timeline, event)}`;
  }

  function jump(direction: 1 | -1) {
    const event = timeline.eventFrom(playback.t, direction);
    if (event) seek(event.t, event);
  }

  function show(event: GameEvent) {
    seek(event.t, event);
    map.reveal();
  }

  function act(action: KeyAction) {
    if (action === "toggle") playback.toggle();
    else if (action === "start") seek(0);
    else if (action === "end") seek(playback.duration);
    else if (action === "next") jump(1);
    else if (action === "previous") jump(-1);
    else seek(playback.t + action.by);
  }
</script>

<div class="replay" {@attach (root) => fitMap(root, wide.current)}>
  <p class="game-line">{label}</p>
  <Scoreboard {timeline} t={playback.t} />
  <!-- The page's order follows the layout, so focus follows the screen. -->
  {#if wide.current}<Roster {timeline} t={playback.t} side="blue" />{/if}
  <RiftMap bind:this={map} {timeline} t={playback.t} />
  <Transport {timeline} {playback} {spoken} onaction={act} />
  <GoldTimeline
    {timeline}
    t={playback.t}
    {focused}
    onseek={seek}
    onhover={(event) => (focused = event)}
    onshow={show}
    onaction={act}
  />
  <KillFeed {timeline} t={playback.t} rows={wide.current ? 12 : 8} onshow={show} />
  {#if !wide.current}<Roster {timeline} t={playback.t} side="blue" />{/if}
  <Roster {timeline} t={playback.t} side="red" />
</div>

<style>
  /* One column by default, in reading order: score, map, controls, gold chart, feed, rosters. On
     larger screens the same parts go to named areas (each part says which is its own). */
  .replay {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .game-line {
    display: none;
    margin: 0;
    font: 700 15px/1.2 var(--font-ui);
    color: var(--color-gold-2);
  }
  @media (max-width: 760px) {
    .game-line {
      display: block;
    }
  }
  /* Room for the controls, which are fixed to the bottom edge. */
  @media (max-width: 1279px) {
    .replay {
      padding-bottom: 120px;
    }
  }
  @media (max-height: 500px) {
    .replay {
      padding-bottom: 0;
    }
  }
  /* Tablets: map and kill feed side by side, the gold chart, then both rosters side by side. The
     feed is 260 px; the rosters split the width in half (hence the middle column). */
  @media (min-width: 761px) and (max-width: 1279px) {
    .replay {
      grid-template-columns: calc(50% - 8px) minmax(0, 1fr) 260px;
      grid-template-areas:
        "hud hud hud"
        "map map feed"
        "tl tl tl"
        "blue red red";
      column-gap: 16px;
    }
  }
  /* The map column is exactly the map (--map-size, set by fitMap); the rosters and the feed share
     the rest evenly. */
  @media (min-width: 1280px) {
    .replay {
      grid-template-columns:
        minmax(250px, 1fr) var(--map-size, minmax(0, 1fr)) minmax(250px, 1fr)
        minmax(250px, 1fr);
      grid-template-areas:
        "hud hud hud hud"
        "blue map feed red"
        "tr tr tr tr"
        "tl tl tl tl";
      gap: 12px 20px;
    }
  }
  /* Tall desktops: the replay fills the screen below the top bar, all of it visible at once. The
     top bar, the way back and the screen's padding (main.css) take the rest. */
  @media (min-width: 1280px) and (min-height: 860px) {
    .replay {
      grid-template-rows: auto minmax(0, 1fr) auto auto;
      height: calc(100dvh - 106px);
      row-gap: 10px;
    }
  }
</style>
