<!-- The replay of one game: the score, the map between both rosters, the kills, the controls and the
     gold chart. This file owns the time and the layout; each part draws itself from them. -->
<script setup lang="ts">
import { useMediaQuery } from "@vueuse/core";
import { computed, onMounted, ref, shallowRef, useTemplateRef, watch } from "vue";
import { locale } from "../i18n";
import { clock } from "../format";
import type { GameRef } from "../answer";
import type { GameEvent, Replay } from "./parse";
import type { KeyAction } from "./keys";
import { fitMap, WIDE } from "./layout";
import { englishItems } from "./items";
import { Timeline } from "./timeline";
import { describe } from "./words";
import Feed from "./Feed.vue";
import GoldTimeline from "./GoldTimeline.vue";
import RiftMap from "./RiftMap.vue";
import Roster from "./Roster.vue";
import Scoreboard from "./Scoreboard.vue";
import Transport from "./Transport.vue";
import { usePlayback } from "./use-playback";

const { replay, game } = defineProps<{ replay: Replay; game: GameRef }>();

// One replay per mount: the props never change after it.
const timeline = new Timeline(replay);
// The game's file has them in Portuguese.
if (locale.value === "en") void englishItems(timeline);
/** A play opens a few seconds before it, so it is seen coming. */
const playback = usePlayback(timeline, game.t === null ? 0 : game.t - 5);
const wide = useMediaQuery(WIDE);
const phone = useMediaQuery("(max-width: 760px)");

/** The event a jump, the feed or the list went to. Opened a few seconds before a play, it is the
    play. */
const focused = shallowRef(
  timeline.markers.find((e) => e.t >= playback.t && e.t <= playback.t + 6) ?? null,
);
/** The marker of the chart under the mouse. */
const hovered = shallowRef<GameEvent | null>(null);
/** The event the chart names: once the game goes past the one in focus, the latest. */
const named = computed(() => {
  if (hovered.value) return hovered.value;
  if (focused.value && playback.t <= focused.value.t) return focused.value;
  return timeline.lastEvent(playback.t) ?? null;
});
/** Polite announcement for explicit jumps only (never during playback or dragging). */
const spoken = ref("");
const root = useTemplateRef("root");
const map = useTemplateRef("map");

onMounted(() => {
  watch(wide, (now, _was, onCleanup) => onCleanup(fitMap(root.value!, now)), {
    immediate: true,
    flush: "post",
  });
});

function seek(t: number, event: GameEvent | null = null) {
  playback.seek(t);
  focused.value = event;
  if (event) spoken.value = `${clock(event.t)}, ${describe(timeline, event)}`;
}

function jump(direction: 1 | -1) {
  const event = timeline.eventFrom(playback.t, direction);
  if (event) seek(event.t, event);
}

function show(event: GameEvent) {
  seek(event.t, event);
  map.value?.reveal();
}

function act(action: KeyAction) {
  if (action === "toggle") playback.toggle();
  else if (action === "start") seek(0);
  else if (action === "end") seek(timeline.duration);
  else if (action === "next") jump(1);
  else if (action === "previous") jump(-1);
  else seek(playback.t + action.by);
}
</script>

<template>
  <div ref="root" class="replay">
    <Scoreboard :timeline :t="playback.t" />
    <!-- The page's order follows the layout, so focus follows the screen. -->
    <Roster v-if="wide" :timeline :t="playback.t" side="blue" />
    <RiftMap ref="map" :timeline :t="playback.t" />
    <Feed v-if="phone" :timeline :t="playback.t" @show="show" @seek="seek">
      <template #gold>
        <GoldTimeline :timeline :t="playback.t" @seek="seek" @action="act" />
      </template>
      <template #players>
        <div class="rosters">
          <Roster :timeline :t="playback.t" side="blue" />
          <Roster :timeline :t="playback.t" side="red" />
        </div>
      </template>
    </Feed>
    <Feed v-else :timeline :t="playback.t" @show="show" @seek="seek" />
    <Transport :timeline :playback :named :spoken @seek="seek" @action="act" />
    <template v-if="!phone">
      <GoldTimeline
        :timeline
        :t="playback.t"
        @seek="seek"
        @hover="hovered = $event"
        @action="act"
      />
      <Roster v-if="!wide" :timeline :t="playback.t" side="blue" />
      <Roster :timeline :t="playback.t" side="red" />
    </template>
  </div>
</template>

<style scoped>
/* In reading order by default: score, map and what the tabs show. On larger
   screens the same parts go to named areas (each part says which is its own). */
.replay {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 8px;
}
@media (max-width: 760px) {
  .replay > * {
    grid-column: 1 / -1;
  }
  .rosters {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
}
/* Room for the controls, which are fixed to the bottom edge. */
@media (max-width: 1279px) {
  .replay {
    padding-bottom: 120px;
  }
}
@media (max-width: 760px) {
  .replay {
    padding-bottom: 142px;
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
   way back and the screen's padding (main.css) take the rest. */
@media (min-width: 1280px) and (min-height: 860px) {
  .replay {
    grid-template-rows: auto minmax(0, 1fr) auto auto;
    height: calc(100dvh - 62px);
    row-gap: 10px;
  }
}
</style>
