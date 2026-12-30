<!-- The questions of someone about to ask; the others are on /sobre and /about (faq.ts has them all). -->
<script setup lang="ts">
import { ref } from "vue";
import { locale, t } from "../i18n";
import { aboutPage } from "../links";
import { HOME_FAQ } from "./faq";
import FaqList from "./FaqList.vue";

/** Under an answer: one quiet line that opens. */
defineProps<{ folded: boolean }>();
const open = ref(false);
</script>

<template>
  <aside class="faq" :class="{ frame: !folded }" aria-labelledby="faq-title">
    <h2 id="faq-title" :class="{ 'section-title': !folded, 'faq-fold': folded }">
      <button
        v-if="folded"
        class="btn-link"
        type="button"
        :aria-expanded="open"
        @click="open = !open"
      >
        {{ t("page.faq") }}
      </button>
      <template v-else>{{ t("page.faq") }}</template>
    </h2>
    <div :hidden="folded && !open">
      <FaqList :items="HOME_FAQ[locale]" />
      <p class="faq-more">
        <a :href="`${aboutPage()}#${locale === 'en' ? 'questions' : 'perguntas'}`">{{
          t("page.faqMore")
        }}</a>
      </p>
    </div>
  </aside>
</template>
