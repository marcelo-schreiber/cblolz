<!-- The question box and its button. -->
<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { MAX_QUESTION_LENGTH } from "../config";
import { formatWait } from "../format";

/** `cooldown`: seconds until another question may be asked. */
const { busy, cooldown } = defineProps<{ busy: boolean; cooldown: number }>();
const emit = defineEmits<{ submit: [] }>();
const question = defineModel<string>({ required: true });

const box = useTemplateRef("box");
defineExpose({ focus: () => box.value?.focus() });

const label = computed(() => {
  if (busy) return "Perguntando…";
  return cooldown > 0 ? `Aguarde ${formatWait(cooldown)}` : "Perguntar";
});

// Not v-model on the textarea: it waits for the end of a composition, and on Android every word
// being typed is one, so the counter would lag behind.
const onInput = (event: Event) =>
  (question.value = (event.currentTarget as HTMLTextAreaElement).value);

function onEnter(event: KeyboardEvent) {
  if (event.shiftKey || event.isComposing) return;
  event.preventDefault();
  emit("submit");
}
</script>

<template>
  <form id="ask-form" class="ask-form" novalidate @submit.prevent="emit('submit')">
    <label class="visually-hidden" for="question">Pergunta</label>
    <textarea
      id="question"
      ref="box"
      name="question"
      rows="2"
      maxlength="2000"
      placeholder="Quem mais morreu antes dos 10 minutos em 2024?"
      autocomplete="off"
      :value="question"
      @input="onInput"
      @keydown.enter="onEnter"
    ></textarea>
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
        type="submit"
        autocomplete="off"
        :disabled="busy || cooldown > 0"
      >
        {{ label }}
      </button>
    </div>
  </form>
</template>
