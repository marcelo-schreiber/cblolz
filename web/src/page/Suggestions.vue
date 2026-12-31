<!-- Under the box at the start: the examples, or the visitor's own conversations once this browser has
     asked something. -->
<script setup lang="ts">
import { useTimeoutFn } from "@vueuse/core";
import { ref } from "vue";
import { t } from "../i18n";
import Examples from "./Examples.vue";
import type { Asked } from "./use-asking";

defineProps<{
  /** Newest first (their text is the visitor's). */
  asked: Asked[];
}>();
/** Conversations shown before "Ver todas". */
const FIRST = 4;
const all = ref(false);

const emit = defineEmits<{ ask: [question: string]; open: [id: string]; clear: [] }>();

/** Whole conversations go, for good: the first press only asks. */
const sure = ref(false);
const { start, stop } = useTimeoutFn(() => (sure.value = false), 4_000, { immediate: false });
function clear(event: MouseEvent) {
  // The second press of a double click came before the question could be read.
  if (sure.value && event.detail > 1) return;
  sure.value = !sure.value;
  if (sure.value) start();
  else {
    stop();
    emit("clear");
  }
}
</script>

<template>
  <div id="examples" :hidden="asked.length > 0">
    <h2 class="section-title examples-title">{{ t("page.examples") }}</h2>
    <Examples @ask="emit('ask', $event)" />
  </div>
  <div id="history" :hidden="asked.length === 0">
    <div class="history-head">
      <h2 id="history-title" class="section-title examples-title">{{ t("page.yours") }}</h2>
      <button
        v-if="!all && asked.length > FIRST"
        class="btn-link"
        type="button"
        @click="all = true"
      >
        {{ t("page.seeAll", { n: asked.length }) }}
      </button>
      <button id="history-clear" class="btn-link" :class="{ sure }" type="button" @click="clear">
        <span>{{ t("page.clearHistory") }}</span>
        <span>{{ t("page.clearSure") }}</span>
      </button>
      <span class="visually-hidden" role="status">{{ sure ? t("page.clearSure") : "" }}</span>
    </div>
    <ul class="examples-list" aria-labelledby="history-title">
      <li v-for="{ id, question, count } in all ? asked : asked.slice(0, FIRST)" :key="id">
        <button class="example" type="button" data-history @click="emit('open', id)">
          <span class="example-text" :title="question">{{ question }}</span>
          <span v-if="count > 1" class="example-count">{{ t("page.questions", count) }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
