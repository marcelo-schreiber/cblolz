<!-- What went wrong, and how long to wait if the API said so. -->
<script setup lang="ts">
import type { AskError } from "../api";
import { formatWait } from "../format";

defineProps<{ error: AskError }>();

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
</script>

<template>
  <article
    class="result result-state result-error"
    :class="{ waits: error.retryAfterSeconds !== undefined }"
    role="alert"
  >
    <h2 class="result-title">{{ TITLES[error.code] ?? "Algo deu errado" }}</h2>
    <p class="result-answer">{{ error.message }}</p>
    <p v-if="error.retryAfterSeconds !== undefined" class="result-wait">
      Tente de novo em <span class="timer">{{ formatWait(error.retryAfterSeconds) }}</span>
    </p>
  </article>
</template>
