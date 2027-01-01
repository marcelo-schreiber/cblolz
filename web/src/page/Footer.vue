<!-- The other pages and the credits, on every page. Only written by the build: the browser runs nothing for them. -->
<script setup lang="ts">
import { GITHUB_URL } from "../config";
import { locale, t } from "../i18n";
import { home, pageLink, type Page } from "../links";
import LanguageLink from "./LanguageLink.vue";

/** The page it is on, which it does not link to. */
defineProps<{ page: Page }>();
</script>

<template>
  <div class="footer-inner">
    <p class="footer-links">
      <a v-if="page !== 'home'" :href="home()">{{ t("footer.ask") }}</a>
      <a v-if="page !== 'about'" :href="pageLink('about')">{{ t("page.about") }}</a>
      <a v-if="page !== 'connect'" :href="pageLink('connect')">{{ t("page.connect") }}</a>
      <a v-if="page !== 'privacy'" :href="pageLink('privacy')">{{ t("footer.privacy") }}</a>
      <LanguageLink :page />
      <a :href="GITHUB_URL" rel="noopener">{{ t("footer.code") }}</a>
    </p>
    <p class="caption">
      {{ t("footer.data") }} <a href="https://lol.fandom.com" rel="noopener">Leaguepedia</a>,
      {{ t("footer.under") }}
      <a
        :href="`https://creativecommons.org/licenses/by-sa/3.0/deed.${locale.toLowerCase()}`"
        rel="noopener license"
        >CC BY-SA 3.0</a
      >.
    </p>
    <p class="caption footer-legal" lang="en">
      cblolz isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or
      anyone officially involved in producing or managing Riot Games properties. Riot Games, and all
      associated properties are trademarks or registered trademarks of Riot Games, Inc.
    </p>
  </div>
</template>
