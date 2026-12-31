<!-- "Pergunte mais sobre isso", under an answer: the next question of the same conversation. The box
     at the top always starts a new one. -->
<script setup lang="ts">
import { t } from "../i18n";
import { MAX_QUESTION_LENGTH } from "../config";
import { askLabel } from "../format";

defineProps<{
  busy: boolean;
  /** Seconds until another question may be asked. */
  cooldown: number;
}>();
const emit = defineEmits<{ submit: [] }>();
const question = defineModel<string>({ required: true });

// Not v-model on the input: on Android it lags behind (see AskForm.vue).
const onInput = (event: Event) =>
  (question.value = (event.currentTarget as HTMLInputElement).value);
</script>

<template>
  <form id="follow-up-form" class="follow-up" novalidate @submit.prevent="emit('submit')">
    <label class="result-sub" for="follow-up">{{ t("ask.more") }}</label>
    <div class="follow-up-row">
      <input
        id="follow-up"
        name="follow-up"
        type="text"
        enterkeyhint="send"
        :maxlength="MAX_QUESTION_LENGTH"
        :placeholder="t('ask.morePlaceholder')"
        autocomplete="off"
        :value="question"
        @input="onInput"
      />
      <button
        class="btn-hex"
        :class="{ quiet: question.trim() === '' }"
        type="submit"
        :disabled="busy || cooldown > 0"
      >
        {{ askLabel(busy, cooldown) }}
      </button>
    </div>
  </form>
</template>
