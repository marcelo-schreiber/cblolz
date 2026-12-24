<!-- The latest kills, newest first; each one goes to its moment. -->
<script setup lang="ts">
import { computed } from "vue";
import { clock } from "../format";
import type { GameEvent } from "./parse";
import type { Timeline } from "./timeline";
import { describe } from "./words";
import EventIcon from "./EventIcon.vue";
import KillFeedName from "./KillFeedName.vue";

const { timeline, t, rows } = defineProps<{ timeline: Timeline; t: number; rows: number }>();
const emit = defineEmits<{ show: [event: GameEvent] }>();

const kills = computed(() =>
  timeline
    .killsUntil(t)
    .slice(-rows)
    .reverse()
    .map((kill) => ({ kill, side: timeline.sideOf(kill.team_id) })),
);
</script>

<template>
  <div class="feed-col">
    <h2 id="feed-title">
      Abates
      <span class="visually-hidden">até {{ clock(t) }}; escolha um para ir ao momento</span>
    </h2>
    <ol class="feed" aria-labelledby="feed-title">
      <li v-if="kills.length === 0" class="none">Nenhum abate ainda.</li>
      <li
        v-for="{ kill, side } in kills"
        :key="`${kill.t}-${kill.killer}-${kill.victim}`"
        :class="side"
      >
        <button :title="describe(timeline, kill)" @click="emit('show', kill)">
          <span class="when"
            >{{ clock(kill.t)
            }}<span class="visually-hidden">&nbsp;{{ timeline.teamName(side) }}:&nbsp;</span></span
          >
          <KillFeedName :timeline :nickname="kill.killer" otherwise="execução" />
          <span class="x"
            ><EventIcon type="kill" :size="12" /><span class="visually-hidden"
              >&nbsp;abateu&nbsp;</span
            ></span
          >
          <KillFeedName :timeline :nickname="kill.victim" otherwise="" />
        </button>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.feed-col {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-height: 0;
  overflow: hidden;
}
h2 {
  margin: 0 0 6px;
  font: 700 16px/1.2 var(--font-ui);
  color: var(--color-gold-2);
}
.feed {
  display: grid;
  gap: 4px;
  align-content: start;
  width: 100%;
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow: hidden;
  list-style: none;
}
li {
  display: flex;
}
.none {
  align-items: center;
  height: 34px;
  font: 600 13px var(--font-ui);
  color: var(--color-ink-3);
}
/* Every kill takes one line of the same height, in columns: time, killer, victim. The side shows
   in the color and in where the thick edge is (blue left, red right). */
button {
  flex: 1;
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) 14px minmax(0, 1fr);
  align-items: center;
  gap: 6px;
  min-width: 0;
  height: 34px;
  padding: 0 8px;
  text-align: left;
  font: 600 14px/1.1 var(--font-ui);
  color: var(--color-ink);
  background: var(--color-field);
  border: 1px solid var(--color-edge);
  border-left: 3px solid var(--color-blue);
  cursor: pointer;
  animation: appear 0.3s ease-out;
}
.red button {
  border-left: 1px solid var(--color-edge);
  border-right: 3px solid var(--color-red);
}
button:hover {
  background: var(--color-panel-raised);
}
.x {
  text-align: center;
  color: var(--color-gold-2);
}
.when {
  color: var(--color-ink-3);
}
@keyframes appear {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  button {
    animation: none;
  }
}
/* Under the chart the feed keeps room for its four kills from the start. */
@media (max-width: 760px) {
  .feed {
    min-height: calc(4 * 34px + 3 * 4px);
  }
  li:nth-child(n + 5) {
    display: none;
  }
}
/* Beside the map the list stretches to its row but never sizes it (contain: size): new kills would
   otherwise grow the row and push the chart down. Older ones scroll inside it. */
@media (min-width: 761px) {
  .feed-col {
    grid-area: feed;
    contain: size;
    overflow: hidden auto;
    scrollbar-gutter: stable;
  }
}
</style>
