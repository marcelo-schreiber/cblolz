<!-- Questions to start from. Their answers are ready (ready.ts). -->
<script setup lang="ts">
import { EXAMPLES } from "./examples";

defineProps<{ disabled: boolean }>();
const emit = defineEmits<{ ask: [question: string] }>();
</script>

<template>
  <ul class="examples-list examples-five" aria-label="Exemplos">
    <li v-for="[label, question, opens] in EXAMPLES" :key="label">
      <button
        class="example"
        type="button"
        :data-example="question"
        :disabled
        @click="emit('ask', question)"
      >
        {{ label }}
        <span v-if="opens" class="example-opens">{{ opens }}</span>
      </button>
    </li>
  </ul>
</template>
