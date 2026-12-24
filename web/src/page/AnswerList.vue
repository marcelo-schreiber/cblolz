<!-- A list answer: the name on the left and its number on the right. Short names sit side by side;
     when any is long or has a detail (a game, a tournament), each item takes the whole width. -->
<script setup lang="ts">
import { computed } from "vue";
import type { AnswerItem } from "../answer";

const { items } = defineProps<{ items: AnswerItem[] }>();

/** A name longer than this does not fit a card of the grid on one line, beside its value. */
const LONG = 24;

/** "TitaN — INTZ x RED Canids · CBLOL 2023" is a name and what it is about. */
const lines = computed(() =>
  items.map(({ label, value }) => {
    const [, name = label, detail] = /^(.+?)\s+[—–]\s+(.+)$/.exec(label) ?? [];
    return { name, detail, value };
  }),
);
const wide = computed(() => lines.value.some((l) => l.detail || l.name.length > LONG));
</script>

<template>
  <ol class="answer-list" :class="{ wide }">
    <li v-for="({ name, detail, value }, i) in lines" :key="i">
      <span class="answer-label"
        >{{ name }} <span v-if="detail" class="answer-detail">{{ detail }}</span></span
      >
      <span v-if="value" class="answer-value">{{ value }}</span>
    </li>
  </ol>
</template>
