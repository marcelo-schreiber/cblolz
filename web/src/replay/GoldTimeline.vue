<!-- The gold-difference chart, which is also the scrubber, with its legend. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useTemplateRef, watch } from "vue";
import type { GameEvent } from "./parse";
import { GoldChart } from "./gold-chart";
import { keyAction, type KeyAction } from "./keys";
import { EVENTS } from "./event-icons";
import type { Timeline } from "./timeline";
import { goldSummary, timeText } from "./words";
import EventIcon from "./EventIcon.vue";

const { timeline, t } = defineProps<{
  timeline: Timeline;
  t: number;
}>();
const emit = defineEmits<{
  seek: [t: number, event: GameEvent | null];
  hover: [event: GameEvent | null];
  action: [action: KeyAction];
}>();

const host = useTemplateRef("host");
let chart: GoldChart | undefined;

onMounted(() => {
  chart = new GoldChart(host.value!, timeline, {
    seek: (to, event) => emit("seek", to, event),
    hover: (event) => emit("hover", event),
  });
  chart.setTime(t);
});
onBeforeUnmount(() => chart?.destroy());
watch(
  () => t,
  (now) => chart?.setTime(now),
);

const legend = computed(() =>
  Object.entries(EVENTS).filter(([type]) => timeline.objectives.has(type)),
);
/** The dragons this game had, as they are drawn on the chart. */
const elements = computed(() => [
  ...new Set(timeline.markers.filter((e) => e.event_type === "dragon").map((e) => e.subtype)),
]);

function onKeydown(e: KeyboardEvent) {
  const action = keyAction("gold", e);
  if (!action) return;
  e.preventDefault();
  emit("action", action);
}
</script>

<template>
  <section class="timeline" aria-labelledby="gold-title">
    <h2 id="gold-title">
      Vantagem de ouro
      <span class="tl-hint"
        >(acima {{ timeline.teamName("blue") }}, abaixo {{ timeline.teamName("red") }})</span
      >
    </h2>
    <div
      ref="host"
      class="gold"
      tabindex="0"
      role="slider"
      aria-label="Vantagem de ouro por minuto"
      aria-valuemin="0"
      :aria-valuemax="timeline.duration"
      :aria-valuenow="Math.round(t)"
      :aria-valuetext="timeText(timeline, t)"
      aria-describedby="gold-help gold-sum"
      @keydown="onKeydown"
    ></div>
    <p id="gold-help" class="visually-hidden">
      Espaço assiste ou pausa; setas vão ao evento anterior ou seguinte; Home e End, ao início e ao
      fim.
    </p>
    <p id="gold-sum" class="visually-hidden">{{ goldSummary(timeline) }}</p>
    <ul class="legend" aria-label="Legenda">
      <li v-for="[type, { name }] in legend" :key="type" :class="type">
        <template v-if="type === 'dragon'">
          <EventIcon v-for="subtype in elements" :key="String(subtype)" :type :subtype />
        </template>
        <i v-else-if="type === 'kill'" class="tick"></i>
        <EventIcon v-else :type />
        {{ name }}
      </li>
    </ul>
    <p class="rest">Torres, inibidores e larvas estão em Eventos.</p>
  </section>
</template>

<style scoped>
.timeline {
  position: relative;
  display: grid;
  gap: 6px 24px;
  padding: 12px 20px 10px;
  background: var(--color-panel);
  border: 1px solid var(--color-gold-4);
}
h2 {
  margin: 0;
  font: 700 16px/1.3 var(--font-ui);
  color: var(--color-gold-2);
}
.tl-hint {
  font-weight: 600;
  color: var(--color-ink-2);
}
.gold {
  width: 100%;
  min-width: 0;
  min-height: 246px;
  cursor: ew-resize;
  user-select: none;
  touch-action: pan-y;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  margin: 0;
  padding: 0;
  list-style: none;
  font: 600 15px/1.4 var(--font-ui);
  color: var(--color-ink-2);
}
.legend li {
  display: flex;
  align-items: center;
  gap: 4px;
}
/* Said only where they are left out. */
.rest {
  display: none;
  margin: 0;
  font: 600 14px/1.3 var(--font-ui);
  color: var(--color-ink-2);
}
/* As it is drawn on the chart. */
.tick {
  width: 3px;
  height: 10px;
  margin: 0 9px 0 3px;
  background: var(--color-blue);
  box-shadow: 6px 0 0 var(--color-red);
}
@media (max-width: 760px) {
  /* Left out of a narrow chart (gold-chart.ts). */
  .legend .tower,
  .legend .inhibitor,
  .legend .void_grub {
    display: none;
  }
  .rest {
    display: block;
  }
  .timeline {
    padding-inline: 12px;
  }
  .tl-hint {
    display: block;
    font-size: 14px;
  }
}
@media (min-width: 761px) {
  .timeline {
    grid-area: tl;
  }
}
/* The title and the legend on one line. */
@media (min-width: 1280px) {
  .timeline {
    grid-template-columns: auto minmax(0, 1fr);
  }
  .gold {
    grid-row: 2;
    grid-column: 1 / -1;
  }
  .legend {
    justify-content: flex-end;
  }
}
</style>
