<!-- An answer: the text (and a list) first, then what was assumed, what limits cut, and the rows.
     An LLM wrote all of it, so it only ever reaches the page as text: never v-html here. -->
<script setup lang="ts">
import { computed, ref } from "vue";
import { t } from "../i18n";
import { shareAnswer } from "../api";
import { gameName } from "../format";
import { addressOf } from "../links";
import type { AskResponse, GameRef } from "../answer";
import { isRefusal } from "../thread";
import { chartOfRows } from "../chart/from-rows";
import { resolveChart } from "../chart/resolve";
import AnswerList from "./AnswerList.vue";
import AnswerTable from "./AnswerTable.vue";
import ChartTabs from "./ChartTabs.vue";
import Feedback from "./Feedback.vue";
import ReplayButton from "./ReplayButton.vue";
import ShareButton from "./ShareButton.vue";
import type { PageOptions, Source } from "./use-asking";

const { question, typed, response, from, options } = defineProps<{
  /** In full. */
  question: string;
  /** As it was typed, when it was read as something else. */
  typed: string | null;
  response: AskResponse;
  from: Source;
  options: PageOptions;
}>();
const emit = defineEmits<{ watchGame: [game: GameRef, button: HTMLElement] }>();

/** It only says that the data does not answer. */
const refused = computed(() => isRefusal(response));

/** Where it came from, when this visitor did not ask it. */
const origin = computed(() => {
  if (from.is === "ready") return t("answer.fromReady", { date: from.date });
  if (from.is === "shared") return t("answer.fromShared");
  return null;
});

/** Has a link already, or what it takes to make one. */
const shareable = computed(
  () =>
    from.is === "shared" ||
    from.is === "ready" ||
    (response.share !== null && options.feedbackUrl !== undefined),
);
/** Asked for "right or wrong" once: a saved one was asked when it came. */
const judged = computed(
  () => (from.is === "api" || from.is === "shared") && options.feedbackUrl !== undefined,
);
async function link(): Promise<URL | null> {
  if (from.is === "shared") return addressOf({ shared: from.id });
  if (from.is === "ready") return addressOf({ question });
  const shared = await shareAnswer(response.share!, {
    ...options,
    baseUrl: options.feedbackUrl!,
  });
  return shared === null ? null : addressOf({ shared });
}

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
const chart = computed(() => {
  if (chartFailed.value) return null;
  if (response.heatMap && data.value) {
    return { type: "map" as const, heat: response.heatMap, data: data.value };
  }
  // A list of games keeps its replay buttons in sight, not a tab away.
  const ours = response.games === null ? chartOfRows(response.items, data.value) : null;
  return resolveChart(response.chart ?? ours, data.value);
});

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
  <article class="result">
    <!-- A follow-up was written in full by the LLM: whoever asked sees what was answered. -->
    <p v-if="typed !== null" class="result-question">{{ t("answer.readAs") }} {{ question }}</p>
    <p v-if="origin" class="result-saved">{{ origin }}</p>
    <!-- Over a chart no list follows: the ":" that announces one would hang. -->
    <p class="result-answer">
      {{ chart ? response.answer.replace(/:$/, "") : response.answer }}
    </p>
    <p v-if="single" class="replay-open">
      <ReplayButton :game="single" @open="open" />
      <span class="replay-game">{{ gameName(single.label) }}</span>
    </p>
    <AnswerList v-if="response.items.length > 0 && !chart" :items="response.items" />
    <section v-if="response.assumptions.length > 0" class="result-block">
      <h3 class="result-sub">{{ t("answer.assumptions") }}</h3>
      <ul class="assumptions">
        <li v-for="(line, i) in response.assumptions" :key="i">{{ line }}</li>
      </ul>
    </section>
    <section v-if="response.notes.length > 0" class="result-block">
      <h3 class="result-sub">{{ t("answer.notes") }}</h3>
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
        <summary class="result-sub">{{ t("answer.dataCount", { n: data.rows.length }) }}</summary>
        <AnswerTable :data :games="rowGames" @open="open" />
      </details>
      <section v-else class="result-block result-data">
        <h3 class="result-sub">{{ t("answer.dataCount", { n: data.rows.length }) }}</h3>
        <AnswerTable :data :games="rowGames" @open="open" />
      </section>
    </template>
    <slot></slot>
    <div v-if="judged || shareable" class="result-foot">
      <Feedback v-if="judged" :question :response :options :refused />
      <ShareButton v-if="shareable" :link :title="question" />
    </div>
  </article>
</template>
