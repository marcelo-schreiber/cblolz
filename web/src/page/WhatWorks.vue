<!-- After a question the data does not answer: what it does answer, with examples. -->
<script setup lang="ts">
import { t } from "../i18n";
import Examples from "./Examples.vue";

defineProps<{ disabled: boolean }>();
const emit = defineEmits<{ ask: [question: string] }>();
</script>

<template>
  <section class="result-block">
    <p class="result-hint">{{ t("page.onlyCblol") }}</p>
    <Examples :disabled @ask="emit('ask', $event)" />
  </section>
</template>
