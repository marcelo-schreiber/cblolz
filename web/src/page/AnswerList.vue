<!-- A list answer: the name on the left and its number on the right. Amounts get a bar behind them, one
     per line. Otherwise short names sit side by side; when any is long or has a detail (a game, a
     tournament), each item takes the whole width. -->
<script setup lang="ts">
import { computed } from "vue";
import type { AnswerItem } from "../answer";

const { items } = defineProps<{ items: AnswerItem[] }>();

/** A name longer than this does not fit a card of the grid on one line, beside its value. */
const LONG = 24;

/** "1.234", "46,7%" as a number; null for anything that is not an amount ("10:22", "Jhin"). */
function amount(value: string): number | null {
  if (!/^\d{1,3}(\.\d{3})+(,\d+)?%?$|^\d+(,\d+)?%?$/.test(value)) return null;
  return Number(value.replace(/\.|%/g, "").replace(",", "."));
}

/** "TitaN — INTZ x RED Canids · CBLOL 2023" is a name and what it is about. */
const lines = computed(() =>
  items.map(({ label, value }) => {
    const [, name = label, detail] = /^(.+?)\s+[—–]\s+(.+)$/.exec(label) ?? [];
    return { name, detail, value };
  }),
);
/** Each amount as a share of the largest, or null if they are not amounts to compare. */
const shares = computed(() => {
  const amounts = items.map((item) => amount(item.value));
  if (items.length < 3 || amounts.includes(null)) return null;
  const known = amounts as number[];
  const years = known.every((n) => Number.isInteger(n) && n > 1990 && n < 2100);
  const top = Math.max(...known);
  return years || top === 0 ? null : known.map((n) => (n / top) * 100);
});
const wide = computed(() => lines.value.some((l) => l.detail || l.name.length > LONG));
</script>

<template>
  <ol class="answer-list" :class="{ wide, ranked: shares }">
    <li v-for="({ name, detail, value }, i) in lines" :key="i">
      <span class="answer-label"
        >{{ name }} <span v-if="detail" class="answer-detail">{{ detail }}</span></span
      >
      <span v-if="shares" class="answer-amount">
        <!-- The longest leaves room for its number. -->
        <span
          class="answer-bar"
          aria-hidden="true"
          :style="{ width: `calc((100% - 8ch) * ${shares[i]! / 100})` }"
        ></span>
        <span class="answer-value">{{ value }}</span>
      </span>
      <span v-else-if="value" class="answer-value">{{ value }}</span>
    </li>
  </ol>
</template>
