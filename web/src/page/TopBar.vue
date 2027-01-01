<!-- The top of every page but the question box's (App.vue), whose bar also has the server's status. -->
<script setup lang="ts">
import { GITHUB_URL } from "../config";
import { t } from "../i18n";
import { home, type Page } from "../links";
import LanguageLink from "./LanguageLink.vue";

defineProps<{ page: Page }>();
</script>

<template>
  <header class="topbar">
    <nav class="nav" :aria-label="t('page.main')">
      <a class="wordmark" :href="home()">cblolz</a>
      <span class="nav-links">
        <a :href="home()">{{ t("footer.ask") }}</a>
        <LanguageLink :page />
        <a class="nav-github" :href="GITHUB_URL" rel="noopener">GitHub</a>
      </span>
    </nav>
  </header>
</template>
