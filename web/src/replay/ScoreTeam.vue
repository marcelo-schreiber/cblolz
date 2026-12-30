<!-- A team's name in the score bar, with the winner's tag. -->
<script setup lang="ts">
import { t } from "../i18n";
import type { Side, Timeline } from "./timeline";

defineProps<{ timeline: Timeline; side: Side }>();
</script>

<template>
  <span class="side" :class="side">
    <span class="name">{{ timeline.teamName(side) }}</span>
    <span v-if="timeline.teamName(side) === timeline.game.winner" class="won"
      ><span class="visually-hidden">, </span>{{ t("replay.victory") }}</span
    >
  </span>
</template>

<style scoped>
.side {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  min-width: 0;
}
/* The name next to the score, its tag outside. */
.side.blue {
  flex-direction: row-reverse;
}
/* No room beside the name: under it. */
@media (max-width: 1279px) {
  .side {
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
  }
  .side.blue {
    flex-direction: column;
    align-items: flex-end;
  }
}
.name {
  min-width: 0;
  color: var(--side);
}
/* The winner's name has a gold tag from the start. */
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
    line-height: 1.1;
  }
}
</style>
