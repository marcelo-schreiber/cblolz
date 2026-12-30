<!-- The question box and its button. -->
<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { t } from "../i18n";
import { MAX_QUESTION_LENGTH } from "../config";
import { formatWait } from "../format";
import ControlIcon from "../replay/ControlIcon.vue";

/** `cooldown`: seconds until another question may be asked. */
const { busy, cooldown, answered } = defineProps<{
  busy: boolean;
  cooldown: number;
  /** The question on screen already: asking it again is not the next step. */
  answered: string | null;
}>();
const emit = defineEmits<{ submit: [] }>();
const question = defineModel<string>({ required: true });

const box = useTemplateRef("box");
defineExpose({ focus: () => box.value?.focus() });

const label = computed(() => {
  if (busy) return t("ask.asking");
  return cooldown > 0 ? t("ask.wait", { time: formatWait(cooldown) }) : t("ask.ask");
});

// Not v-model on the textarea: it waits for the end of a composition, and on Android every word
// being typed is one, so the counter would lag behind.
const onInput = (event: Event) =>
  (question.value = (event.currentTarget as HTMLTextAreaElement).value);

function clear() {
  question.value = "";
  box.value?.focus();
}

function onEnter(event: KeyboardEvent) {
  if (event.shiftKey || event.isComposing) return;
  event.preventDefault();
  emit("submit");
}
</script>

<template>
  <form id="ask-form" class="ask-form" novalidate @submit.prevent="emit('submit')">
    <label class="visually-hidden" for="question">{{ t("ask.label") }}</label>
    <div class="ask-input">
      <textarea
        id="question"
        ref="box"
        name="question"
        rows="2"
        maxlength="2000"
        :placeholder="t('ask.placeholder')"
        autocomplete="off"
        :value="question"
        @input="onInput"
        @keydown.enter="onEnter"
      ></textarea>
      <button
        v-if="answered !== null && question !== '' && !busy"
        class="ask-clear"
        type="button"
        :aria-label="t('ask.clear')"
        @click="clear"
      >
        <ControlIcon name="close" />
      </button>
    </div>
    <div class="ask-row">
      <!-- What was typed before the page's code arrived is not in the HTML's count. -->
      <span
        id="counter"
        class="ask-counter"
        :class="{
          near: question.length > MAX_QUESTION_LENGTH * 0.8,
          over: question.length > MAX_QUESTION_LENGTH,
        }"
        data-allow-mismatch
        >{{ question.length }}/{{ MAX_QUESTION_LENGTH }}</span
      >
      <button
        id="ask-button"
        class="btn-hex"
        :class="{ quiet: answered !== null && question.trim() === answered }"
        type="submit"
        autocomplete="off"
        :disabled="busy || cooldown > 0"
      >
        {{ label }}
      </button>
    </div>
    <p v-if="t('ask.note')" class="ask-note">{{ t("ask.note") }}</p>
  </form>
</template>
