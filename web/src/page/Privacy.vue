<!-- /privacidade and /privacy, for the site and the MCP server. Written into its HTML by the build and
     never run in the browser, like About.vue. The words are in privacy.ts. -->
<script setup lang="ts">
import { GITHUB_URL } from "../config";
import { locale } from "../i18n";
import { PRIVACY } from "./privacy";
import TopBar from "./TopBar.vue";

const words = PRIVACY[locale.value];
</script>

<template>
  <TopBar page="privacy" />
  <main class="about">
    <header>
      <h1 class="hero-title">{{ words.title }}</h1>
      <p class="hero-lead">{{ words.lead }}</p>
      <p class="about-note">{{ words.updated }}</p>
    </header>

    <section v-for="{ id, title, items } in words.sections" :key="id" :aria-labelledby="id">
      <h2 :id class="section-title">{{ title }}</h2>
      <dl class="about-data">
        <div v-for="[term, text] in items" :key="term">
          <dt>{{ term }}</dt>
          <dd>{{ text }}</dd>
        </div>
      </dl>
    </section>

    <section aria-labelledby="ask">
      <h2 id="ask" class="section-title">{{ words.ask.title }}</h2>
      <p>{{ words.ask.text }}</p>
      <p>
        <a :href="`${GITHUB_URL}/issues/new`" rel="noopener">{{ words.ask.link }}</a>
      </p>
    </section>
  </main>
</template>
