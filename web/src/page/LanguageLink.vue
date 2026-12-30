<!-- The way to the same page in the other language. -->
<script setup lang="ts">
import { locale } from "../i18n";

withDefaults(defineProps<{ about?: boolean }>(), { about: false });
</script>

<template>
  <a v-if="locale === 'en'" :href="about ? '/sobre' : '/'" hreflang="pt-BR" lang="pt-BR"
    >Português</a
  >
  <a v-else :href="about ? '/about' : '/en'" hreflang="en" lang="en">English</a>
</template>
