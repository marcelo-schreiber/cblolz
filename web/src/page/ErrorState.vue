<!-- What went wrong, and how long to wait if the API said so. -->
<script setup lang="ts">
import { computed } from "vue";
import { lookup, t } from "../i18n";
import type { AskError } from "../api";
import { formatWait } from "../format";

const { error, cooldown = null } = defineProps<{
  error: AskError;
  /** Seconds left of the wait, counting down; without it, the wait as the API said it. */
  cooldown?: number | null;
}>();

const title = computed(() => lookup("errorTitle", error.code) ?? t("errorTitle.other"));
/** Some messages of the API start with what the title already says. */
const message = computed(() => {
  const rest = error.message.startsWith(title.value) ? error.message.slice(title.value.length) : "";
  if (!/^[.,] ./.test(rest)) return error.message;
  return rest.charAt(2).toUpperCase() + rest.slice(3);
});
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
      <template v-else>{{ t("error.askNow") }}</template>
    </p>
  </article>
</template>
