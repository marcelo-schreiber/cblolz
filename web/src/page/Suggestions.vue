<!-- Under the box at the start: the examples, or the visitor's own conversations once this browser has
     asked something. -->
<script setup lang="ts">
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
      <button id="history-clear" class="btn-link" type="button" @click="emit('clear')">
        {{ t("page.clearHistory") }}
      </button>
    </div>
    <ul class="examples-list" aria-labelledby="history-title">
      <li v-for="{ id, question, more } in all ? asked : asked.slice(0, FIRST)" :key="id">
        <button class="example" type="button" data-history @click="emit('open', id)">
          <span class="example-text" :title="question">{{ question }}</span>
          <span v-if="more > 0" class="example-more" :aria-label="t('page.moreQuestions', more)"
            >+{{ more }}</span
          >
        </button>
      </li>
    </ul>
  </div>
</template>
