<!-- The questions of someone about to ask; the others are on /sobre and /about (faq.ts has them all). -->
<script setup lang="ts">
import { locale, t } from "../i18n";
import { pageLink } from "../links";
import { HOME_FAQ } from "./faq";
import FaqList from "./FaqList.vue";
</script>

<template>
  <aside class="faq frame" aria-labelledby="faq-title">
    <h2 id="faq-title" class="section-title">{{ t("page.faq") }}</h2>
    <FaqList :items="HOME_FAQ[locale]" />
    <p class="faq-more">
      <a :href="`${pageLink('about')}#${locale === 'en' ? 'questions' : 'perguntas'}`">{{
        t("page.faqMore")
      }}</a>
    </p>
  </aside>
</template>
