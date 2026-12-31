<!-- The questions before the one on screen, oldest first. One whose answer is at hand opens it. -->
<script setup lang="ts">
import { t } from "../i18n";
import type { Turn } from "../thread";

defineProps<{
  turns: Turn[];
  /** Whether its answer can be shown without asking again. */
  openable: (question: string) => boolean;
  /** A question is running. */
  busy: boolean;
}>();
const emit = defineEmits<{ open: [question: string] }>();
</script>

<template>
  <ol class="thread" :aria-label="t('page.earlier')">
    <li v-for="({ question }, i) in turns" :key="i">
      <button
        v-if="openable(question)"
        class="thread-turn"
        type="button"
        data-turn
        :title="question"
        :disabled="busy"
        @click="emit('open', question)"
      >
        {{ question }}
      </button>
      <span v-else class="thread-turn" :title="question">{{ question }}</span>
    </li>
  </ol>
</template>
