<!-- The rows. When each is a game, a first column has its replay button, with the game's name unless
     the row already names both teams. On phones, wide rows become cards. -->
<script setup lang="ts">
import { useMediaQuery } from "@vueuse/core";
import { computed, ref } from "vue";
import { t } from "../i18n";
import type { AnswerData, GameRef } from "../answer";
import { columnLabel, decimalsOf, formatValue, gameName, isNumericColumn } from "../format";
import ReplayButton from "./ReplayButton.vue";

const { data, games } = defineProps<{ data: AnswerData; games: GameRef[] | null }>();
const emit = defineEmits<{ open: [game: GameRef, button: HTMLElement] }>();

/** Rows shown before "Mostrar todas": fewer where each is a card. */
const phone = useMediaQuery("(max-width: 760px)");
const first = computed(() => (phone.value && shape.value.cards ? 5 : 10));
const all = ref(false);
const rows = computed(() => (all.value ? data.rows : data.rows.slice(0, first.value)));

const cls = computed(() =>
  data.columns.map((_, i) => (isNumericColumn(data.rows, i) ? "num" : undefined)),
);
const decimals = computed(() =>
  data.columns.map((_, i) => decimalsOf(data.rows.map((row) => row[i]))),
);
const shape = computed(() => {
  const columns = data.columns.length + (games ? 1 : 0);
  return { few: columns <= 3 && !games, cards: columns > 3 };
});

/** "LOUD x FURIA · CBLOL 2023": the cells of the row that name both teams, or none. */
function teamCells(row: unknown[], game: GameRef | undefined): number[] {
  const teams = game?.label.split(" · ")[0]!.split(" x ") ?? [];
  const at = teams.map((team) => row.findIndex((cell) => cell === team));
  return teams.length === 2 && !at.includes(-1) ? at : [];
}
/** A cell that names one of the row's teams (the winner) has its side's mark too. */
function sideOf(r: number, i: number, cell: unknown): string | undefined {
  const [blue, red] = named.value[r]!;
  if (blue === undefined || red === undefined) return undefined;
  const row = rows.value[r]!;
  if (i === blue || cell === row[blue]) return "of-blue";
  return i === red || cell === row[red] ? "of-red" : undefined;
}
const named = computed(() => rows.value.map((row, r) => teamCells(row, games?.[r])));
</script>

<template>
  <!-- The roles keep it a table for screen readers when phones show the rows as cards. -->
  <div class="table-wrap" tabindex="0" role="region" :aria-label="t('answer.data')">
    <table class="data-table" :class="shape" role="table">
      <thead role="rowgroup">
        <tr role="row">
          <th v-if="games" role="columnheader" scope="col">Replay</th>
          <th
            v-for="(column, i) in data.columns"
            :key="i"
            :class="cls[i]"
            role="columnheader"
            scope="col"
          >
            {{ columnLabel(column) }}
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        <tr v-for="(row, r) in rows" :key="r" role="row">
          <td v-if="games?.[r]" class="replay-cell" role="cell">
            <span>
              <ReplayButton :game="games[r]" short @open="(...of) => emit('open', ...of)" />
              <span v-if="named[r]!.length > 0" class="replay-game told"
                ><span class="of-blue">{{ row[named[r]![0]!] }}</span
                ><span class="x"> {{ t("format.versus") }} </span
                ><span class="of-red">{{ row[named[r]![1]!] }}</span></span
              >
              <span v-else class="replay-game">{{ gameName(games[r].label) }}</span>
            </span>
          </td>
          <td
            v-for="(column, i) in data.columns"
            :key="i"
            :class="[cls[i], { told: named[r]!.includes(i) }]"
            role="cell"
            :data-label="columnLabel(column)"
          >
            <span :class="sideOf(r, i, row[i])">{{
              formatValue(column, row[i], decimals[i])
            }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <button v-if="data.rows.length > rows.length" class="btn-link" type="button" @click="all = true">
    {{ t("answer.allRows", { n: data.rows.length }) }}
  </button>
</template>
