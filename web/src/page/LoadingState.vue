<!-- While a question runs or a game loads, with the time so far. -->
<script setup lang="ts">
import { useIntervalFn } from "@vueuse/core";
import { ref } from "vue";
import { formatWait } from "../format";

defineProps<{ question: string; phase: "waking" | "asking" | "replay" | "shared" }>();

const WORDS = {
  waking: {
    title: "Acordando o servidor",
    hint: "O servidor gratuito dorme quando ninguém usa (até 1 min).",
  },
  asking: { title: "Procurando a resposta", hint: "Costuma levar uns 10 s." },
  shared: { title: "Abrindo a resposta", hint: "Costuma levar uns segundos." },
  replay: { title: "Carregando o jogo", hint: "Costuma levar uns segundos." },
};

const start = Date.now();
const elapsed = ref(0);
useIntervalFn(() => (elapsed.value = Math.round((Date.now() - start) / 1000)), 1000);
</script>

<template>
  <article class="result result-state result-loading" aria-busy="true">
    <div class="ring" aria-hidden="true"></div>
    <h2 class="result-title">{{ WORDS[phase].title }}</h2>
    <p class="result-question">{{ question }}</p>
    <p class="result-hint">
      <span class="timer" aria-hidden="true">{{ formatWait(elapsed) }}</span><br />{{
        WORDS[phase].hint
      }}
    </p>
  </article>
</template>
