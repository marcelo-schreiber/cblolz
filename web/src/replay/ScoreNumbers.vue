<!-- A team's gold and objectives in the score bar: League's icons with how many of each. -->
<script setup lang="ts">
import { t } from "../i18n";
import { num } from "../format";
import type { TeamTally, Timeline } from "./timeline";
import { counters } from "./words";
import EventIcon from "./EventIcon.vue";
import ScoreDragons from "./ScoreDragons.vue";

defineProps<{ timeline: Timeline; tally: TeamTally }>();
</script>

<template>
  <span class="stat">
    <span class="total"
      ><span
        ><b>{{ num(tally.gold) }}</b> {{ t("replay.gold") }}</span
      >
      <ScoreDragons :taken="tally.dragons"
    /></span>
    <span class="counts">
      <span
        v-for="{ type, n, word } in counters(timeline, tally)"
        :key="type"
        :title="word"
        :class="{ zero: n === 0 }"
        ><EventIcon :type :size="26" />
        <span class="count"
          ><b>{{ n }}</b
          ><span class="word">&nbsp;{{ word }}</span></span
        ></span
      >
    </span>
  </span>
</template>

<style scoped>
.stat {
  display: grid;
  flex: none;
  gap: 5px;
  font: 600 17px/1.2 var(--font-ui);
  letter-spacing: 0;
  color: var(--color-ink-2);
  white-space: nowrap;
}
b {
  font-weight: 700;
  color: var(--color-gold-1);
}
.total {
  display: flex;
  align-items: center;
  gap: 12px;
}
.total b {
  font-size: 22px;
}
/* Mirrored: each side's numbers sit over its players. */
.red .total {
  flex-direction: row-reverse;
}
.red .counts {
  justify-content: flex-end;
}
/* Each count has its own column: a new digit moves no neighbor. */
.counts {
  display: flex;
  gap: 6px;
}
.counts > span {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 48px;
}
/* None yet: the ones that count stand out. */
.zero img {
  opacity: 0.45;
}
.zero b {
  color: var(--color-ink-2);
}
/* The name under the number, where the bar has the width; elsewhere for screen readers. */
.word {
  position: absolute;
  width: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
@media (min-width: 1440px) {
  .counts {
    gap: 4px;
  }
  .count {
    display: grid;
    min-width: 44px;
    line-height: 1;
  }
  .word {
    position: static;
    width: auto;
    clip-path: none;
    margin-left: -0.25em;
    font-size: 13px;
  }
}
@media (max-width: 1279px) {
  .stat {
    gap: 4px;
  }
  .stat {
    font-size: 15px;
  }
  .total b {
    font-size: 16px;
  }
  .counts {
    gap: 2px;
  }
  .counts > span {
    gap: 2px;
    min-width: 30px;
  }
  .counts img {
    width: 18px;
    height: 18px;
  }
}
/* Phones: half the bar does not hold the gold and six dragons side by side, so they have a line of
   their own, from the start of the game. */
@media (max-width: 480px) {
  .total,
  .red .total {
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
  }
  .red .total {
    align-items: flex-end;
  }
  .counts {
    flex-wrap: wrap;
    gap: 0;
  }
}
</style>
