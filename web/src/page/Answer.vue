<!-- An answer: the text (and a list) first, then what was assumed, what limits cut, and the rows.
     An LLM wrote all of it, so it only ever reaches the page as text: never v-html here. -->
<script setup lang="ts">
import { computed, ref } from "vue";
import { localName } from "../format";
import type { AskResponse, GameRef } from "../answer";
import { chartOfList } from "../chart/from-list";
import { resolveChart } from "../chart/resolve";
import AnswerList from "./AnswerList.vue";
import AnswerTable from "./AnswerTable.vue";
import ChartTabs from "./ChartTabs.vue";
import Feedback from "./Feedback.vue";
import ReplayButton from "./ReplayButton.vue";
import type { PageOptions } from "./use-asking";

const { question, response, options, refused } = defineProps<{
  question: string;
  response: AskResponse;
  /** From this browser's history, not from the API just now. */
  saved: boolean;
  options: PageOptions;
  /** It only says that the data does not answer. */
  refused?: boolean;
}>();
const emit = defineEmits<{ watchGame: [game: GameRef, button: HTMLElement] }>();

/** The rows without the column of game ids: the replay buttons stand for it. */
const data = computed(() => {
  const { data, games } = response;
  if (data === null || data.rows.length === 0) return null;
  const shown = data.columns.map((column) => column !== games?.column);
  if (!shown.includes(true)) return null;
  return {
    columns: data.columns.filter((_, i) => shown[i]),
    rows: data.rows.map((row) => row.filter((_, i) => shown[i])),
  };
});

/** The chart's code did not load: the rows alone say the same. */
const chartFailed = ref(false);
const chart = computed(() =>
  chartFailed.value
    ? null
    : resolveChart(response.chart ?? chartOfList(response.items, data.value), data.value),
);

/** One game (a play, or several rows of the same game): one button under the answer. */
const single = computed(() => {
  const games = response.games?.rows ?? [];
  if (new Set(games.map((g) => g.id)).size !== 1) return null;
  return games.length === 1 ? games[0]! : { ...games[0]!, t: null };
});
/** Several games: a button on each row of the table. */
const rowGames = computed(() => (single.value ? null : (response.games?.rows ?? null)));
/** The list, or the sentence for a single row, already says what the rows say: they wait closed,
    unless their replays are there. */
const said = computed(
  () => rowGames.value === null && (response.items.length > 0 || data.value?.rows.length === 1),
);
const open = (game: GameRef, button: HTMLElement) => emit("watchGame", game, button);
</script>

<template>
  <article class="result" aria-live="polite">
    <h2 class="section-title">Resposta</h2>
    <p class="result-question">{{ question }}</p>
    <p v-if="saved" class="result-saved">
      Resposta guardada neste navegador. Pergunte de novo para atualizar.
    </p>
    <p class="result-answer">{{ response.answer }}</p>
    <p v-if="single" class="replay-open">
      <ReplayButton :game="single" @open="open" />
      <span class="replay-game">{{ localName(single.label) }}</span>
    </p>
    <AnswerList v-if="response.items.length > 0 && !chart" :items="response.items" />
    <section v-if="response.assumptions.length > 0" class="result-block">
      <h3 class="result-sub">Suposições</h3>
      <ul class="assumptions">
        <li v-for="(line, i) in response.assumptions" :key="i">{{ line }}</li>
      </ul>
    </section>
    <section v-if="response.notes.length > 0" class="result-block">
      <h3 class="result-sub">Observações</h3>
      <ul class="result-notes">
        <li v-for="(line, i) in response.notes" :key="i">{{ line }}</li>
      </ul>
    </section>
    <template v-if="data">
      <ChartTabs
        v-if="chart"
        :chart
        :title="question"
        :answer="response.answer"
        :count="data.rows.length"
        @failed="chartFailed = true"
      >
        <AnswerTable :data :games="rowGames" @open="open" />
      </ChartTabs>
      <details v-else-if="said" class="result-block result-data">
        <summary class="result-sub">Dados ({{ data.rows.length }})</summary>
        <AnswerTable :data :games="rowGames" @open="open" />
      </details>
      <section v-else class="result-block result-data">
        <h3 class="result-sub">Dados ({{ data.rows.length }})</h3>
        <AnswerTable :data :games="rowGames" @open="open" />
      </section>
    </template>
    <slot></slot>
    <Feedback
      v-if="!saved && options.feedbackUrl !== undefined"
      :question
      :response
      :options
      :refused
    />
  </article>
</template>
