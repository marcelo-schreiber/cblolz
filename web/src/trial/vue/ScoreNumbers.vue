<!-- A team's gold and objectives in the score bar. -->
<script setup lang="ts">
import { computed } from "vue";
import { num } from "../../replay/format";
import type { TeamTally, Timeline } from "../shared/timeline";
import { counters, plural } from "../shared/words";

const { timeline, tally } = defineProps<{ timeline: Timeline; tally: TeamTally }>();

const towers = computed(() => tally.count("tower"));
</script>

<template>
  <span class="stat">
    <span
      ><b>{{ num(tally.gold) }}</b> ouro</span
    >
    <span
      ><b>{{ towers }}</b> {{ plural(towers, "torre", "torres") }}</span
    >
    <span v-for="{ type, n, word } in counters(timeline, tally)" :key="type"
      ><b>{{ n }}</b> {{ word }}</span
    >
  </span>
</template>

<style scoped>
/* Each number is right-aligned in its own column: words and neighbors stay put. */
.stat {
  display: grid;
  flex: none;
  grid-template-columns: 6.2em 4.8em;
  gap: 2px 10px;
  font: 600 14px/1.3 var(--font-ui);
  letter-spacing: 0;
  text-align: left;
  color: var(--color-ink-2);
  white-space: nowrap;
}
b {
  display: inline-block;
  min-width: 1.2em;
  font-weight: 700;
  text-align: right;
  color: var(--color-gold-1);
}
.stat > :nth-child(odd) b {
  min-width: 3.7em;
}
@media (max-width: 1279px) {
  .stat {
    display: none;
  }
}
</style>
