<!-- The way to the same page in the other language. -->
<script setup lang="ts">
import { locale } from "../i18n";
</script>

<template>
  <a v-if="locale === 'en'" href="/" hreflang="pt-BR" lang="pt-BR">Português</a>
  <a v-else href="/en" hreflang="en" lang="en">English</a>
</template>
