<!-- After a question the data does not answer: what it does answer, with examples. -->
<script setup lang="ts">
import Examples from "./Examples.vue";

defineProps<{ disabled: boolean }>();
const emit = defineEmits<{ ask: [question: string] }>();
</script>

<template>
  <section class="result-block">
    <p class="result-hint">Só respondo sobre os jogos, times e jogadores do CBLOL. Tente:</p>
    <Examples :disabled @ask="emit('ask', $event)" />
  </section>
</template>
