<!-- The way to the same page in the other language. -->
<script setup lang="ts">
import { locale } from "../i18n";
import { pageLink, type Page } from "../links";

withDefaults(defineProps<{ page?: Page }>(), { page: "home" });
</script>

<template>
  <a v-if="locale === 'en'" :href="pageLink(page, 'pt-BR')" hreflang="pt-BR" lang="pt-BR"
    >Português</a
  >
  <a v-else :href="pageLink(page, 'en')" hreflang="en" lang="en">English</a>
</template>
