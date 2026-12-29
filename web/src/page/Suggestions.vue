<!-- Examples, or the visitor's own questions once this browser has asked something. Under the box at
     first; under the answer once there is one. -->
<script setup lang="ts">
import { computed, ref } from "vue";
import Examples from "./Examples.vue";

const { asked, current } = defineProps<{
  /** The visitor's questions, newest first (their text is the visitor's). */
  asked: string[];
  /** The one on screen. */
  current: string | null;
  /** A question is running. */
  busy: boolean;
  /** The API asked to wait: a saved answer still opens, as it costs nothing. */
  waiting: boolean;
  /** The examples are on screen already, in a refusal. */
  refused?: boolean;
}>();
/** Questions shown before "Ver todas". */
const FIRST = 4;
const all = ref(false);
/** Under its own answer, the only question asked leads nowhere new. */
const alone = computed(() => asked.length === 1 && asked[0] === current);

const emit = defineEmits<{ ask: [question: string]; open: [question: string]; clear: [] }>();
</script>

<template>
  <div id="examples" :hidden="asked.length > 0 || refused">
    <h2 id="examples-title" class="section-title examples-title">Exemplos</h2>
    <Examples :disabled="busy || waiting" @ask="emit('ask', $event)" />
  </div>
  <div id="history" :hidden="asked.length === 0">
    <div v-if="!alone" class="history-head">
      <h2 id="history-title" class="section-title examples-title">Suas perguntas</h2>
      <button
        v-if="!all && asked.length > FIRST"
        class="btn-link"
        type="button"
        @click="all = true"
      >
        Ver todas ({{ asked.length }})
      </button>
      <button id="history-clear" class="btn-link" type="button" @click="emit('clear')">
        Apagar histórico
      </button>
    </div>
    <ul v-if="!alone" class="examples-list" aria-labelledby="history-title">
      <li v-for="question in all ? asked : asked.slice(0, FIRST)" :key="question">
        <button
          class="example"
          type="button"
          data-history
          :aria-current="question === current || undefined"
          :disabled="busy"
          @click="emit('open', question)"
        >
          <span class="example-text" :title="question">{{ question }}</span>
        </button>
      </li>
    </ul>
    <!-- Under an answer, the way on. -->
    <template v-if="current !== null && !refused">
      <h2 class="section-title examples-title">Exemplos</h2>
      <Examples :current :disabled="busy || waiting" @ask="emit('ask', $event)" />
    </template>
  </div>
</template>
