<!-- What happened, beside the map: the kills, or every event of the game, as tabs. On phones, under
     the map, the gold chart and the players (slots) are two more: all of it one tap from the map. -->
<script setup lang="ts">
import { useElementSize } from "@vueuse/core";
import { computed, ref, useTemplateRef } from "vue";
import type { GameEvent } from "./parse";
import type { Timeline } from "./timeline";
import EventList from "./EventList.vue";

const { timeline, t } = defineProps<{ timeline: Timeline; t: number }>();
const emit = defineEmits<{ show: [event: GameEvent] }>();

const kills = timeline.markers.filter((e) => e.event_type === "kill");
const slots = defineSlots<{ gold?(): unknown; players?(): unknown }>();
const tabs = computed(() => ({
  kills: `Abates (${timeline.killsUntil(t).length})`,
  all: `Eventos (${timeline.markers.filter((e) => e.t <= t).length})`,
  ...(slots.gold ? { gold: "Ouro", players: "Jogadores" } : {}),
}));
type Tab = "kills" | "all" | "gold" | "players";
const tab = ref<Tab>("kills");

/** Beside the map, whole rows that fill its height: as many as fit at 34 px and a gap of 4 px. */
const lists = useTemplateRef("lists");
const { height } = useElementSize(lists);
const row = computed(() => {
  const room = height.value + 4;
  return room < 60 ? 34 : room / Math.floor(room / 38) - 4;
});
</script>

<template>
  <div class="feed-col">
    <div class="feed-tabs" role="group" aria-label="O que mostrar">
      <button
        v-for="(label, which) in tabs"
        :key="which"
        :aria-pressed="tab === which"
        @click="tab = which"
      >
        {{ label }}
      </button>
    </div>
    <div ref="lists" class="lists" :style="{ '--beside': `${row}px` }">
      <EventList
        v-show="tab === 'kills'"
        class="feed"
        aria-label="Abates"
        none="Nenhum abate ainda."
        kills
        :timeline
        :t
        :events="kills"
        @show="emit('show', $event)"
      />
      <EventList
        v-show="tab === 'all'"
        class="ev-list"
        aria-label="Eventos"
        none="Nenhum evento ainda."
        :timeline
        :t
        :events="timeline.markers"
        @show="emit('show', $event)"
      />
      <slot v-if="tab === 'gold'" name="gold"></slot>
      <slot v-if="tab === 'players'" name="players"></slot>
    </div>
  </div>
</template>

<style scoped>
.feed-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.feed-tabs {
  display: flex;
  flex: none;
  gap: 16px;
  margin: 0 10px 8px 0;
  border-bottom: 1px solid var(--color-line-2);
}
button {
  margin-bottom: -1px;
  padding: 2px 0 6px;
  font: 700 16px/1.2 var(--font-ui);
  color: var(--color-ink-2);
  background: none;
  border: 0;
  border-bottom: 2px solid transparent;
  cursor: pointer;
}
button:hover {
  color: var(--color-gold-1);
}
button[aria-pressed="true"] {
  color: var(--color-gold-2);
  border-bottom-color: var(--color-hex);
}
@media (max-width: 760px) {
  .feed-tabs {
    justify-content: space-between;
    gap: 8px;
    margin: 0 0 6px;
  }
  button {
    min-height: var(--target-min);
  }
}
/* Beside the map the column stretches to its row but never sizes it (contain: size): new kills
   would otherwise grow the row and push the chart down. */
@media (min-width: 761px) {
  .feed-col {
    grid-area: feed;
    contain: size;
  }
  .lists {
    --row: var(--beside);
    --rows: 100%;
    flex: 1;
    min-height: 0;
  }
}
</style>
