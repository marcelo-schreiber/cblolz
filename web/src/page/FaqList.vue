<script setup lang="ts">
import type { FaqItem } from "./faq";

defineProps<{ items: readonly FaqItem[] }>();
</script>

<template>
  <div class="faq-list">
    <details v-for="{ question, answer } in items" :key="question" class="disclosure">
      <summary>{{ question }}</summary>
      <div class="disclosure-body">
        <p>{{ answer }}</p>
      </div>
    </details>
  </div>
</template>
