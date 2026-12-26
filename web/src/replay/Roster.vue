<!-- One team's five players at time t. -->
<script setup lang="ts">
import { computed } from "vue";
import type { Side, Timeline } from "./timeline";
import PlayerCard from "./PlayerCard.vue";

const { timeline, t, side } = defineProps<{ timeline: Timeline; t: number; side: Side }>();

const kda = computed(() => timeline.kdaAt(t));
const players = computed(() => timeline.playersAt(t).filter((p) => p.player.side === side));
</script>

<template>
  <section class="roster" :class="side" :aria-labelledby="`roster-${side}`">
    <h2 :id="`roster-${side}`">{{ timeline.teamName(side) }}</h2>
    <PlayerCard
      v-for="now in players"
      :key="now.player.nickname"
      :timeline
      :now
      :t
      :kda="kda.get(now.player.nickname)!"
    />
  </section>
</template>

<style scoped>
.roster {
  display: grid;
  gap: 6px;
  align-content: start;
}
.blue {
  --side: var(--color-blue);
}
.red {
  --side: var(--color-red);
}
h2 {
  margin: 0;
  padding: 2px 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: 700 16px/1.3 var(--font-ui);
  color: var(--color-void);
  background: var(--side);
}
/* The score bar right over it says it. */
@media (min-width: 1280px), (max-width: 760px) {
  h2 {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    clip-path: inset(50%);
  }
}
@media (min-width: 761px) {
  .blue {
    grid-area: blue;
  }
  .red {
    grid-area: red;
  }
}
@media (min-width: 1280px) and (min-height: 860px) {
  .roster {
    align-content: stretch;
    min-height: 0;
  }
}
</style>
