<!-- The rows. When each is a game, a last column has its replay button and its name. -->
<script setup lang="ts">
import { computed } from "vue";
import type { AnswerData, GameRef } from "../answer";
import { columnLabel, formatCell, isNumericColumn } from "../format";
import ReplayButton from "./ReplayButton.vue";

const { data } = defineProps<{ data: AnswerData; games: GameRef[] | null }>();
const emit = defineEmits<{ open: [game: GameRef, button: HTMLElement] }>();

const cls = computed(() =>
  data.columns.map((_, i) => (isNumericColumn(data.rows, i) ? "num" : undefined)),
);
</script>

<template>
  <div class="table-wrap" tabindex="0" role="region" aria-label="Dados">
    <table class="data-table">
      <thead>
        <tr>
          <th v-for="(column, i) in data.columns" :key="i" :class="cls[i]" scope="col">
            {{ columnLabel(column) }}
          </th>
          <th v-if="games" scope="col">Replay</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, r) in data.rows" :key="r">
          <td v-for="(_, i) in data.columns" :key="i" :class="cls[i]">{{ formatCell(row[i]) }}</td>
          <td v-if="games?.[r]" class="replay-cell">
            <span>
              <ReplayButton :game="games[r]" short @open="(...of) => emit('open', ...of)" />
              <span class="replay-game">{{ games[r].label }}</span>
            </span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
