<!-- The page: the question, its result and, in place of both, the replay of a game. It is also
     written into index.html when the site is built (vite.config.ts), so what it shows first must not
     depend on the browser. -->
<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from "vue";
import { t } from "../i18n";
import type { GameRef } from "../answer";
import { GITHUB_URL } from "../config";
import ControlIcon from "../replay/ControlIcon.vue";
import Answer from "./Answer.vue";
import AskForm from "./AskForm.vue";
import ErrorState from "./ErrorState.vue";
import Faq from "./Faq.vue";
import LoadingState from "./LoadingState.vue";
import ReplayScreen from "./ReplayScreen.vue";
import FollowUp from "./FollowUp.vue";
import StatusBadge from "./StatusBadge.vue";
import Thread from "./Thread.vue";
import WhatWorks from "./WhatWorks.vue";
import Suggestions from "./Suggestions.vue";
import { aboutPage, home } from "../links";
import LanguageLink from "./LanguageLink.vue";
import { useAsking, type PageOptions } from "./use-asking";
import { renamed, resultOf } from "./use-places";

const { options } = defineProps<{ options: PageOptions }>();

const {
  question,
  more,
  view,
  thread,
  refused,
  places,
  status,
  busy,
  cooldown,
  asked,
  submit,
  follow,
  open,
  openable,
  example,
  forget,
} = useAsking(options);
const { place } = places;
const title = useTemplateRef("title");
const form = useTemplateRef("form");
const band = useTemplateRef("band");
const result = useTemplateRef("result");

/** What the corner says: a question under way, or a pause, over a server that is up. */
const shown = computed(() => {
  if (status.value !== "ready") return status.value;
  if (busy.value) return "asking";
  return cooldown.value > 0 ? "waiting" : "ready";
});
/** The question on screen. */
const current = computed(() =>
  view.value && "question" in view.value ? view.value.question || null : null,
);

async function ask() {
  if (!(await submit())) form.value?.focus();
}

/** Empties the box and goes to it. */
function askAnother() {
  question.value = "";
  form.value?.focus();
}

watch(view, async () => {
  // A chart draws itself a moment after it enters the page: the old height holds until then, or the
  // page would be shorter for an instant and the browser would scroll it up.
  const box = result.value!;
  box.style.minHeight = `${box.offsetHeight}px`;
  await nextTick();
  requestAnimationFrame(() => (box.style.minHeight = ""));
});

/* ---------- from one place to another ---------- */

/** The button that opened the replay: the answer waits behind it, as it was. */
let opener: HTMLElement | null = null;

function watchGame(game: GameRef, button: HTMLElement) {
  opener = button;
  const { question, shared } = place.value;
  places.go({ question, shared, game });
}

watch(place, async (now, before) => {
  if (renamed(now, before)) return;
  await nextTick();
  if (now.scroll !== null) {
    // Seen before: the page is where it was left.
    window.scrollTo(0, now.scroll);
    if (before.game && opener?.isConnected && resultOf(now) === resultOf(before)) {
      opener.focus({ preventScroll: true });
    }
    // The button that led here is gone.
    else if ((before.game || resultOf(before) !== "") && resultOf(now) === "") {
      title.value?.focus({ preventScroll: true });
    }
  } else if (now.game) window.scrollTo(0, 0);
  // Side by side with the rest, the result fits under the question; stacked, it goes first.
  else if (window.matchMedia("(min-width: 1100px)").matches) window.scrollTo({ top: 0 });
  else band.value?.scrollIntoView({ behavior: "smooth", block: "start" });
});
</script>

<template>
  <!-- A replay needs the height: its own head takes the bar's place. -->
  <header v-if="!place.game" class="topbar">
    <nav class="nav" :aria-label="t('page.main')">
      <button v-if="view !== null" class="back-link" type="button" data-home @click="places.home()">
        <ControlIcon name="back" :size="20" /> {{ t("page.back")
        }}<span class="word">&nbsp;{{ t("page.toStart") }}</span>
      </button>
      <a class="wordmark" :href="home()" @click.exact.prevent="places.home()">cblolz</a>
      <button v-if="view !== null" class="btn-link new-question" type="button" @click="askAnother">
        {{ t("page.newQuestion") }}
      </button>
      <span v-if="view === null" class="nav-links">
        <a :href="aboutPage()">{{ t("page.about") }}</a>
        <LanguageLink />
        <a class="nav-github" :href="GITHUB_URL" rel="noopener">GitHub</a>
      </span>
      <StatusBadge :status="shown" />
    </nav>
  </header>
  <main class="page" :class="{ answering: view !== null }" :hidden="place.game !== null">
    <section class="frame hero" aria-labelledby="hero-title">
      <h1 id="hero-title" ref="title" class="hero-title" tabindex="-1">{{ t("page.title") }}</h1>
      <p class="hero-lead">{{ t("page.lead") }}</p>
      <AskForm
        ref="form"
        v-model="question"
        :busy
        :cooldown
        :answered="view?.is === 'loading' ? null : current"
        @submit="ask()"
      />
      <Suggestions
        v-if="view === null"
        :asked
        :current
        :busy
        @ask="example"
        @open="open"
        @clear="forget"
      />
    </section>
    <section
      id="result-band"
      ref="band"
      class="frame result-band"
      :hidden="view === null"
      :aria-label="t('page.result')"
    >
      <Thread
        v-if="view !== null && view.previous.length > 0"
        :turns="view.previous"
        :openable
        :busy
        @open="open"
      />
      <div id="result" ref="result">
        <LoadingState
          v-if="view?.is === 'loading'"
          :key="view.phase"
          :question="view.question"
          :phase="view.phase"
          :follow-up="view.previous.length > 0"
        />
        <ErrorState v-else-if="view?.is === 'error'" :error="view.error" :cooldown />
        <!-- A new answer is a new element: its tab and its feedback start over. -->
        <Answer
          v-else-if="view?.is === 'answer'"
          :key="view.question + view.from.is"
          v-bind="view"
          :options
          @watch-game="watchGame"
          :refused
        >
          <WhatWorks v-if="refused" :disabled="busy" @ask="example" />
        </Answer>
        <WhatWorks v-if="refused && view?.is === 'error'" :disabled="busy" @ask="example" />
      </div>
      <FollowUp v-if="thread.length > 0" v-model="more" :busy :cooldown @submit="follow()" />
    </section>
    <!-- With a result on screen, the ways on are under it. -->
    <section v-if="view !== null" class="next" :aria-label="t('page.questions')">
      <Suggestions :asked :current :busy :refused @ask="example" @open="open" @clear="forget" />
    </section>
    <Faq :folded="view !== null" />
    <!-- Here before the answer is: screen readers only tell what changes in a region they know. -->
    <p class="visually-hidden" role="status">
      {{ view?.is === "answer" ? view.response.answer : "" }}
    </p>
  </main>
  <!-- A replay takes the screen on its own (three columns and a map need the whole width). -->
  <main v-if="place.game" id="replay-screen" class="replay-screen" tabindex="-1">
    <ReplayScreen
      :key="place.depth"
      :game="place.game"
      :over-answer="view !== null"
      :options
      @back="places.back()"
    />
  </main>
</template>
