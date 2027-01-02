<!-- /conectar and /connect: how to use Gume from Claude or ChatGPT (the MCP server). Written into its
     HTML by the build and never run in the browser, like About.vue. The words are in connect.ts. -->
<script setup lang="ts">
import { ADD_TO_CLAUDE, MCP_URL } from "../config";
import { locale } from "../i18n";
import { pageLink } from "../links";
import { CONNECT } from "./connect";
import TopBar from "./TopBar.vue";

const words = CONNECT[locale.value];
const command = `claude mcp add --transport http gume ${MCP_URL}`;
</script>

<template>
  <TopBar page="connect" />
  <main class="about">
    <header>
      <h1 class="hero-title">{{ words.title }}</h1>
      <p class="hero-lead">{{ words.lead }}</p>
      <p class="connect-actions">
        <a class="btn-hex" :href="ADD_TO_CLAUDE" rel="noopener">{{ words.add }}</a>
        <a href="#chatgpt">{{ words.toChatgpt }}</a>
      </p>
      <h2 id="address" class="result-sub">{{ words.address }}</h2>
      <pre
        class="about-sql copyable"
        tabindex="0"
        aria-labelledby="address"
      ><code>{{ MCP_URL }}</code></pre>
    </header>

    <section aria-labelledby="asking">
      <h2 id="asking" class="section-title">{{ words.asking.title }}</h2>
      <p>{{ words.asking.lead }}</p>
      <ul class="about-questions">
        <li v-for="question in words.asking.questions" :key="question">{{ question }}</li>
      </ul>
      <div class="about-example">
        <h3>{{ words.example.question }}</h3>
        <p class="about-answer">{{ words.example.answer }}</p>
        <p>
          {{ words.example.from }} <a :href="words.example.href">{{ words.example.replay }}</a>
        </p>
      </div>
    </section>

    <section
      v-for="[id, assistant] in [
        ['claude', words.claude],
        ['chatgpt', words.chatgpt],
      ] as const"
      :key="id"
      :aria-labelledby="id"
    >
      <h2 :id class="section-title">{{ assistant.title }}</h2>
      <ol class="about-steps">
        <li v-for="step in assistant.steps" :key="step.title">
          <h3>{{ step.title }}</h3>
          <p>{{ step.text }}</p>
          <p v-if="step.link">
            <a :href="step.link.href" rel="noopener">{{ step.link.text }}</a>
          </p>
        </li>
      </ol>
      <p class="about-note">{{ assistant.note }}</p>
    </section>

    <section aria-labelledby="claude-code">
      <h2 id="claude-code" class="section-title">{{ words.code.title }}</h2>
      <p>{{ words.code.text }}</p>
      <pre
        class="about-sql copyable"
        tabindex="0"
        aria-labelledby="claude-code"
      ><code>{{ command }}</code></pre>
    </section>

    <section aria-labelledby="know">
      <h2 id="know" class="section-title">{{ words.know.title }}</h2>
      <dl class="about-data">
        <div v-for="{ term, text } in words.know.items" :key="term">
          <dt>{{ term }}</dt>
          <dd>{{ text }}</dd>
        </div>
      </dl>
      <p class="about-note">
        <a :href="pageLink('privacy')">{{ words.privacy }}</a>
      </p>
    </section>
  </main>
</template>
