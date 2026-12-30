<!-- "Right or wrong?" under an answer: "Certa" sends at once, "Errada" first opens an optional
     comment. One verdict per answer. It goes to the feedback Worker on Cloudflare (not to the API on
     Render), with the question and the answer as shown: a candidate for the eval dataset. -->
<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from "vue";
import { t } from "../i18n";
import type { AskResponse } from "../answer";
import type { PageOptions } from "./use-asking";

const { question, response, options, refused } = defineProps<{
  question: string;
  response: AskResponse;
  options: PageOptions;
  /** No answer to judge: was there one to give? "Não" says the refusal is right. */
  refused?: boolean;
}>();

/** The Worker refuses longer comments, and bodies over 32 KB: past this, the rows are left out. */
const MAX_COMMENT_LENGTH = 500;
const MAX_PAYLOAD_BYTES = 30_000;

const state = ref<"idle" | "sending" | "sent" | "failed">("idle");

const wrong = ref(false);
const comment = ref("");
const box = useTemplateRef("box");

async function openComment() {
  wrong.value = true;
  await nextTick();
  box.value?.focus();
}

async function send(verdict: "right" | "wrong") {
  if (state.value === "sending") return;
  state.value = "sending";
  const { answer, items, assumptions, notes, data } = response;
  const text = verdict === "wrong" ? comment.value.trim().slice(0, MAX_COMMENT_LENGTH) : "";
  const payload = { verdict, comment: text, question, answer, items, assumptions, notes, data };
  let body = JSON.stringify(payload);
  if (new Blob([body]).size > MAX_PAYLOAD_BYTES) body = JSON.stringify({ ...payload, data: null });
  try {
    const { ok } = await (options.fetch ?? fetch)(`${options.feedbackUrl}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(10_000),
      credentials: "omit",
    });
    state.value = ok ? "sent" : "failed";
  } catch {
    state.value = "failed";
  }
}
</script>

<template>
  <div class="feedback">
    <div class="feedback-row">
      <span class="feedback-question">{{
        t(refused ? "feedback.refusedQuestion" : "feedback.question")
      }}</span>
      <div class="feedback-choices" :class="{ refused }" :hidden="state === 'sent'">
        <button
          class="btn-ghost"
          type="button"
          data-verdict="right"
          :disabled="state === 'sending'"
          @click="send('right')"
        >
          {{ t(refused ? "feedback.refusedRight" : "feedback.right") }}
        </button>
        <button
          class="btn-ghost"
          type="button"
          data-verdict="wrong"
          :aria-pressed="wrong || undefined"
          :disabled="state === 'sending'"
          @click="openComment"
        >
          {{ t(refused ? "feedback.refusedWrong" : "feedback.wrong") }}
        </button>
      </div>
      <p class="feedback-status" role="status">
        {{ state === "idle" ? "" : t(`feedback.${state}`) }}
      </p>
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
        :placeholder="t(refused ? 'feedback.whatMissing' : 'feedback.whatWrong')"
        :aria-label="t('feedback.what')"
        :disabled="state === 'sending'"
      ></textarea>
      <button class="btn-ghost" type="submit" :disabled="state === 'sending'">
        {{ t("feedback.send") }}
      </button>
    </form>
  </div>
</template>
