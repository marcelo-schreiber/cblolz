<!-- "Right or wrong?" under an answer: "Certa" sends at once, "Errada" first opens an optional
     comment. One verdict per answer. -->
<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from "vue";
import type { AskResponse } from "../answer";
import { feedbackPayload, MAX_COMMENT_LENGTH, sendFeedback, type Verdict } from "../feedback";
import type { PageOptions } from "./use-asking";

const { question, response, options } = defineProps<{
  question: string;
  response: AskResponse;
  options: PageOptions;
}>();

const state = ref<"idle" | "sending" | "sent" | "failed">("idle");
const STATUS = {
  idle: "",
  sending: "Enviando…",
  sent: "Obrigado.",
  failed: "Não deu para enviar.",
};

const wrong = ref(false);
const comment = ref("");
const box = useTemplateRef("box");

async function openComment() {
  wrong.value = true;
  await nextTick();
  box.value?.focus();
}

async function send(verdict: Verdict) {
  if (state.value === "sending") return;
  state.value = "sending";
  const text = verdict === "wrong" ? comment.value : "";
  const ok = await sendFeedback(feedbackPayload(question, response, verdict, text), options);
  state.value = ok ? "sent" : "failed";
}
</script>

<template>
  <div class="feedback">
    <div class="feedback-row">
      <span class="feedback-question">A resposta está certa?</span>
      <div class="feedback-choices" :hidden="state === 'sent'">
        <button
          class="btn-ghost"
          type="button"
          data-verdict="right"
          :disabled="state === 'sending'"
          @click="send('right')"
        >
          Certa
        </button>
        <button
          class="btn-ghost"
          type="button"
          data-verdict="wrong"
          :aria-pressed="wrong || undefined"
          :disabled="state === 'sending'"
          @click="openComment"
        >
          Errada
        </button>
      </div>
      <p class="feedback-status" role="status">{{ STATUS[state] }}</p>
    </div>
    <form
      class="feedback-form"
      :hidden="!wrong || state === 'sent'"
      @submit.prevent="send('wrong')"
    >
      <textarea
        ref="box"
        v-model="comment"
        rows="2"
        :maxlength="MAX_COMMENT_LENGTH"
        placeholder="O que está errado? (opcional)"
        aria-label="O que está errado"
        :disabled="state === 'sending'"
      ></textarea>
      <button class="btn-ghost" type="submit" :disabled="state === 'sending'">Enviar</button>
    </form>
  </div>
</template>
