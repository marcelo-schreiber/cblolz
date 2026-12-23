<!-- Every marker of the chart as a list: the way in for keyboards and screen readers. -->
<script setup lang="ts">
import { useTemplateRef } from "vue";
import { clock } from "../../replay/format";
import type { GameEvent } from "../../replay/types";
import { MARK } from "../shared/marks";
import type { Timeline } from "../shared/timeline";
import { describe } from "../shared/words";
import DragonIcon from "./DragonIcon.vue";

defineProps<{ timeline: Timeline; t: number }>();
const emit = defineEmits<{ show: [event: GameEvent] }>();

const list = useTemplateRef("list");
const summary = useTemplateRef("summary");

/** Escape closes the list (on wide screens it covers the chart). */
function close() {
  if (!list.value?.open) return;
  list.value.open = false;
  summary.value?.focus();
}
</script>

<template>
  <details ref="list" class="events" @keydown.escape="close">
    <summary ref="summary">Lista de eventos ({{ timeline.markers.length }})</summary>
    <ol class="ev-list">
      <li v-for="(e, i) in timeline.markers" :key="i">
        <button :aria-current="Math.abs(e.t - t) < 1" @click="emit('show', e)">
          <span class="when">{{ clock(e.t) }}</span>
          <DragonIcon v-if="e.event_type === 'dragon'" :subtype="e.subtype" />
          <span v-else aria-hidden="true" :style="{ color: MARK[e.event_type]?.color }">{{
            MARK[e.event_type]?.glyph ?? "•"
          }}</span>
          {{ describe(timeline, e) }}
        </button>
      </li>
    </ol>
  </details>
</template>

<style scoped>
.events {
  flex-basis: 100%;
  padding: 0;
  border: 0;
}
summary {
  min-height: 0;
  padding: 4px 0;
  font: 700 15px var(--font-ui);
  color: var(--color-gold-2);
  cursor: pointer;
}
.ev-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 3px;
  max-height: 220px;
  margin: 4px 0 0;
  padding: 0;
  overflow: auto;
  list-style: none;
}
button {
  width: 100%;
  padding: 5px 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
  font: 600 13px var(--font-ui);
  color: var(--color-ink);
  background: var(--color-field);
  border: 1px solid var(--color-edge);
  cursor: pointer;
}
button:hover {
  background: var(--color-panel-raised);
}
button[aria-current="true"] {
  border-color: var(--color-hex);
}
svg {
  vertical-align: -2px;
}
.when {
  margin-right: 6px;
  font-variant-numeric: tabular-nums;
  color: var(--color-ink-2);
}
/* Beside the map everything is on screen, so the list opens over the chart, not under it. */
@media (min-width: 1280px) {
  .events {
    flex: none;
  }
  .ev-list {
    position: absolute;
    inset: auto -1px 40px;
    z-index: 2;
    max-height: 252px;
    padding: 10px;
    background: var(--color-panel);
    border: 1px solid var(--color-gold-3);
  }
}
</style>
