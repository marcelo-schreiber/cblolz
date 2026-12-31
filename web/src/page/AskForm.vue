<!-- A question box and its button: the one at the start, or the one under a conversation. -->
<script setup lang="ts">
import { ref, useTemplateRef, watch } from "vue";
import { t } from "../i18n";
import { MAX_QUESTION_LENGTH } from "../config";
import { askLabel } from "../format";

const { id, busy, cooldown } = defineProps<{
  /** Of the box, and the start of the form's and the button's. */
  id: "question" | "follow-up";
  busy: boolean;
  /** Seconds until another question may be asked. */
  cooldown: number;
}>();
const emit = defineEmits<{ submit: [] }>();
const question = defineModel<string>({ required: true });

const box = useTemplateRef("box");
defineExpose({ focus: () => box.value?.focus({ preventScroll: true }) });

/** Why the text cannot be asked. */
const problem = ref("");
watch(question, () => (problem.value = ""));

function send() {
  if (busy || cooldown > 0) return;
  const { length } = question.value.trim();
  if (length === 0) problem.value = t("ask.empty");
  else if (length > MAX_QUESTION_LENGTH) {
    problem.value = t("ask.long", { n: MAX_QUESTION_LENGTH });
  } else {
    emit("submit");
    return;
  }
  box.value?.focus();
}

// Not v-model on the textarea: it waits for the end of a composition, and on Android every word
// being typed is one, so the counter would lag behind.
const onInput = (event: Event) =>
  (question.value = (event.currentTarget as HTMLTextAreaElement).value);

function onEnter(event: KeyboardEvent) {
  if (event.shiftKey || event.isComposing) return;
  event.preventDefault();
  send();
}
</script>

<template>
  <form
    :id="`${id}-form`"
    class="ask-form"
    :class="{ composer: id === 'follow-up' }"
    novalidate
    @submit.prevent="send"
  >
    <label class="visually-hidden" :for="id">{{
      t(id === "question" ? "ask.label" : "ask.more")
    }}</label>
    <textarea
      :id
      ref="box"
      :name="id"
      :rows="id === 'question' ? 2 : 1"
      maxlength="2000"
      enterkeyhint="send"
      :placeholder="t(id === 'question' ? 'ask.placeholder' : 'ask.morePlaceholder')"
      autocomplete="off"
      :value="question"
      @input="onInput"
      @keydown.enter="onEnter"
    ></textarea>
    <div class="ask-row">
      <!-- What was typed before the page's code arrived is not in the HTML's count. -->
      <span
        class="ask-counter"
        :class="{
          near: question.length > MAX_QUESTION_LENGTH * 0.8,
          over: question.length > MAX_QUESTION_LENGTH,
        }"
        data-allow-mismatch
        >{{ question.length }}/{{ MAX_QUESTION_LENGTH }}</span
      >
      <button
        :id="`${id}-button`"
        class="btn-hex"
        :class="{ quiet: id === 'follow-up' && question.trim() === '' }"
        type="submit"
        autocomplete="off"
        :disabled="busy || cooldown > 0"
      >
        <!-- In a conversation, the question on its way says so itself. -->
        {{ askLabel(busy && id === "question", cooldown) }}
      </button>
    </div>
    <p v-if="problem" class="ask-problem" role="alert">{{ problem }}</p>
  </form>
</template>
