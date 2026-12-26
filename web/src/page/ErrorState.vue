<!-- What went wrong, and how long to wait if the API said so. -->
<script setup lang="ts">
import { computed } from "vue";
import type { AskError } from "../api";
import { formatWait } from "../format";

const { error, cooldown = null } = defineProps<{
  error: AskError;
  /** Seconds left of the wait, counting down; without it, the wait as the API said it. */
  cooldown?: number | null;
}>();

const TITLES: Record<string, string> = {
  RATE_LIMITED: "Muitas perguntas seguidas",
  DAILY_LIMIT: "Limite diário atingido",
  NO_VALID_SQL: "Não consegui responder",
  BUSY: "Servidor ocupado",
  UNAVAILABLE: "Indisponível",
  TIMEOUT: "Demorou demais",
  NETWORK: "Sem conexão",
  BAD_RESPONSE: "Resposta inesperada",
  INVALID_QUESTION: "Pergunta inválida",
};
const title = computed(() => TITLES[error.code] ?? "Algo deu errado");
/** Some messages of the API start with what the title already says. */
const message = computed(() =>
  error.message.startsWith(`${title.value}. `)
    ? error.message.slice(title.value.length + 2)
    : error.message,
);
const left = computed(() => cooldown ?? error.retryAfterSeconds ?? 0);
</script>

<template>
  <article
    class="result result-state result-error"
    :class="{ waits: error.retryAfterSeconds !== undefined }"
    role="alert"
  >
    <h2 class="result-title">{{ title }}</h2>
    <p class="result-message">{{ message }}</p>
    <!-- Not announced every second: the alert says it once, the button counts too. -->
    <p v-if="error.retryAfterSeconds !== undefined" class="result-wait" aria-live="off">
      <template v-if="left > 0"
        ><span class="timer">{{ formatWait(left) }}</span></template
      >
      <template v-else>Já dá para perguntar.</template>
    </p>
  </article>
</template>
