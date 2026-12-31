<!-- While a question runs or a game loads, with the time so far. -->
<script setup lang="ts">
import { useIntervalFn } from "@vueuse/core";
import { ref } from "vue";
import { t } from "../i18n";
import { formatWait } from "../format";

defineProps<{
  question: string;
  phase: "waking" | "asking" | "replay" | "shared";
  /** The box at the top does not say it. */
  followUp?: boolean;
}>();

const start = Date.now();
const elapsed = ref(0);
useIntervalFn(() => (elapsed.value = Math.round((Date.now() - start) / 1000)), 1000);
</script>

<template>
  <article class="result result-state result-loading" aria-busy="true">
    <div class="ring" aria-hidden="true"></div>
    <h2 class="result-title">{{ t(`loading.${phase}`) }}</h2>
    <p class="result-question" :class="{ shown: followUp }">{{ question }}</p>
    <p class="result-hint">
      <span class="timer" aria-hidden="true">{{ formatWait(elapsed) }}</span><br />{{
        t(`loadingHint.${phase}`)
      }}
    </p>
  </article>
</template>
