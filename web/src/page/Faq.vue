<!-- The questions of someone about to ask; the others are on /sobre (faq.ts has them all). -->
<script setup lang="ts">
import { ref } from "vue";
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
        Perguntas frequentes
      </button>
      <template v-else>Perguntas frequentes</template>
    </h2>
    <div v-show="!folded || open">
      <FaqList :items="HOME_FAQ" />
      <p class="faq-more"><a href="/sobre#perguntas">Privacidade, dados e mais perguntas</a></p>
    </div>
  </aside>
</template>
