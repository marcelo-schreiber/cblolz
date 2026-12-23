<!-- One team's five players at time t. -->
<script setup lang="ts">
import { computed } from "vue";
import type { Side, Timeline } from "../shared/timeline";
import PlayerCard from "./PlayerCard.vue";

const { timeline, t, side } = defineProps<{ timeline: Timeline; t: number; side: Side }>();

const kda = computed(() => timeline.kdaAt(t));
const players = computed(() => timeline.playersAt(t).filter((p) => p.player.side === side));
</script>

<template>
  <section class="roster" :class="side" :aria-labelledby="`roster-${side}`">
    <h2 :id="`roster-${side}`" class="visually-hidden">{{ timeline.teamName(side) }}</h2>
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
@media (max-width: 760px) {
  .roster {
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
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
    min-height: 0;
  }
}
</style>
