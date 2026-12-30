<!-- The credits, on both pages. Only written by the build: the browser runs nothing for them. -->
<script setup lang="ts">
import { GITHUB_URL } from "../config";
import { locale, t } from "../i18n";
import { aboutPage, home } from "../links";
import LanguageLink from "./LanguageLink.vue";

/** On /sobre and /about the link is the other page. */
defineProps<{ about: boolean }>();
</script>

<template>
  <div class="footer-inner">
    <p class="footer-links">
      <a v-if="about" :href="home()">{{ t("footer.ask") }}</a>
      <a v-else :href="aboutPage()">{{ t("page.about") }}</a>
      <LanguageLink :about />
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
