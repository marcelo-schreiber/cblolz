<!-- The minimap with the champions (PixiJS); hover or tap names the nearest one. -->
<script setup lang="ts">
import { useResizeObserver } from "@vueuse/core";
import { onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";
import { t as say } from "../i18n";
import { clock } from "../format";
import { revealMap } from "./layout";
import { PixiRift } from "./rift";
import type { Timeline } from "./timeline";
import { championTip, whereText } from "./words";

const { timeline, t } = defineProps<{ timeline: Timeline; t: number }>();

const host = useTemplateRef("host");
const tip = ref("");
let rift: PixiRift | undefined;

const paint = () => rift?.frame(timeline.playersAt(t), timeline.markers, t);

/** Scrolls to the map where it may be off screen. */
defineExpose({ reveal: () => revealMap(host.value!) });

onMounted(() => {
  rift = new PixiRift(host.value!, timeline);
  void rift.ready.then(paint);
});
onBeforeUnmount(() => rift?.destroy());
// Pixi only follows the window: the map also changes size with the bars around it.
useResizeObserver(host, () => {
  rift?.resize();
  paint();
});
watch(() => t, paint);

function point(e: PointerEvent) {
  const box = host.value!.getBoundingClientRect();
  const nickname = rift?.tokenAt(e.clientX - box.left, e.clientY - box.top) ?? null;
  tip.value = championTip(timeline, nickname, t);
}
</script>

<template>
  <div class="map-cell">
    <div class="map-box">
      <p v-if="t >= timeline.duration" class="winner">
        {{ say("replay.won", { team: timeline.game.winner }) }}
      </p>
      <div
        ref="host"
        class="map"
        tabindex="-1"
        role="img"
        :aria-label="say('replay.mapAt', { time: clock(t) })"
        aria-describedby="where"
        @pointermove="point"
        @pointerdown="point"
        @pointerleave="tip = ''"
      ></div>
      <p v-if="tip" class="map-tip" aria-hidden="true">{{ tip }}</p>
    </div>
    <p id="where" class="visually-hidden">{{ whereText(timeline, t) }}</p>
  </div>
</template>

<style scoped>
.map-cell {
  display: grid;
  justify-items: center;
  align-content: start;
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
  background: var(--color-panel);
  cursor: crosshair;
}
.map:focus {
  outline: none;
}
.map :deep(canvas) {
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
  font: 700 18px/1.2 var(--font-ui);
  color: var(--color-void);
  background: var(--color-gold-2);
}
/* Over the map's edge, so naming a champion moves nothing. */
.map-tip {
  position: absolute;
  bottom: 1px;
  max-width: calc(100% - 2px);
  margin: 0;
  padding: 4px 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  pointer-events: none;
  font: 600 14px/1.4 var(--font-ui);
  color: var(--color-gold-1);
  background: var(--color-void);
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
