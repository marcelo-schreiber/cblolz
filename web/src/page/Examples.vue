<!-- Questions to start from. Their answers are ready (ready.ts). -->
<script setup lang="ts">
import { locale, t } from "../i18n";
import { EXAMPLES } from "./examples";

const { current = null } = defineProps<{
  disabled: boolean;
  /** The question on screen: its example leads nowhere new. */
  current?: string | null;
}>();
const emit = defineEmits<{ ask: [question: string] }>();
</script>

<template>
  <ul class="examples-list examples-five" :aria-label="t('page.examples')">
    <li
      v-for="[label, question, opens] in EXAMPLES[locale].filter(
        (example) => example[1] !== current,
      )"
      :key="label"
    >
      <button
        class="example"
        type="button"
        :data-example="question"
        :disabled
        @click="emit('ask', question)"
      >
        {{ label }}
        <span v-if="opens" class="example-opens">{{ t(`opens.${opens}`) }}</span>
      </button>
    </li>
  </ul>
</template>
