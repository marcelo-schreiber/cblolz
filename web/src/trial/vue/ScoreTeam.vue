<!-- A team's name in the score bar, with the winner's tag. -->
<script setup lang="ts">
import type { Side, Timeline } from "../shared/timeline";

defineProps<{ timeline: Timeline; side: Side }>();
</script>

<template>
  <span class="side" :class="side">
    <span class="name">{{ timeline.teamName(side) }}</span>
    <span v-if="timeline.teamName(side) === timeline.game.winner" class="won"
      ><span class="visually-hidden">, </span>Vitória</span
    >
  </span>
</template>

<style scoped>
.side {
  display: grid;
  gap: 5px;
  min-width: 0;
  justify-items: start;
}
.side.blue {
  justify-items: end;
}
.name {
  min-width: 0;
  padding: 4px 10px;
  color: var(--color-void);
  background: var(--side);
}
/* The winner's name has a gold tag under it from the start (the bar is tall enough). */
.won {
  padding: 2px 8px;
  font: 700 13px/1.2 var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-void);
  background: var(--color-gold-2);
}
@media (max-width: 480px) {
  .name {
    padding: 3px 6px;
  }
}
</style>
