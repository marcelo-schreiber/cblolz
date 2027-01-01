<!-- The page: the start, the conversation on screen and, in place of both, the replay of a game. It is
     also written into index.html when the site is built (vite.config.ts), so what it shows first must
     not depend on the browser. -->
<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from "vue";
import { t } from "../i18n";
import type { GameRef } from "../answer";
import { GITHUB_URL } from "../config";
import ControlIcon from "../replay/ControlIcon.vue";
import { isRefusal } from "../thread";
import Answer from "./Answer.vue";
import AskForm from "./AskForm.vue";
import ErrorState from "./ErrorState.vue";
import Faq from "./Faq.vue";
import LoadingState from "./LoadingState.vue";
import ReplayScreen from "./ReplayScreen.vue";
import StatusBadge from "./StatusBadge.vue";
import WhatWorks from "./WhatWorks.vue";
import Suggestions from "./Suggestions.vue";
import { home, pageLink } from "../links";
import LanguageLink from "./LanguageLink.vue";
import { useAsking, type PageOptions } from "./use-asking";
import { resultOf } from "./use-places";

const { options } = defineProps<{ options: PageOptions }>();

const {
  question,
  more,
  talk,
  places,
  status,
  busy,
  asking,
  cooldown,
  asked,
  submit,
  follow,
  open,
  example,
  forget,
} = useAsking(options);
const { place } = places;
const title = useTemplateRef("title");
const form = useTemplateRef("form");
const composer = useTemplateRef("composer");
const conversation = useTemplateRef("conversation");

/** What the corner says: a question under way, or a pause, over a server that is up. */
const shown = computed(() => {
  if (status.value !== "ready") return status.value;
  if (busy.value) return "asking";
  return cooldown.value > 0 ? "waiting" : "ready";
});
/** The conversation's name for screen readers: its first question. */
const name = computed(
  () => talk.value?.turns[0]?.question || talk.value?.tail?.question || t("page.conversation"),
);
/** The last answer, once it is there. */
const latest = computed(() =>
  talk.value?.tail === null ? (talk.value.turns.at(-1)?.response.answer ?? "") : "",
);
/** Someone's answer that did not open has nothing to ask more about. */
const continues = computed(
  () => talk.value !== null && (place.value.id !== null || talk.value.turns.length > 0),
);

/* ---------- from one place to another ---------- */

const media = (query: string) => window.matchMedia(query).matches;
const smooth = () => (media("(prefers-reduced-motion: reduce)") ? "instant" : "smooth");

/** To the last question, at the top of the screen with its answer under it. */
function toLast(behavior: ScrollBehavior) {
  const turns = conversation.value?.querySelectorAll(".turn") ?? [];
  if (turns.length < 2) window.scrollTo(0, 0);
  else turns[turns.length - 1]!.scrollIntoView({ behavior, block: "start" });
}

/** The next question can be written at once; on a phone the keyboard would cover the answer. */
function toComposer() {
  if (media("(pointer: coarse)")) (document.activeElement as HTMLElement | null)?.blur();
  else composer.value?.focus();
}

/** "Nova conversa" led to the start: its box is next. */
let writing = false;
function askAnother() {
  writing = true;
  places.home();
}

/** The button that opened the replay: the answer waits behind it, as it was. */
let opener: HTMLElement | null = null;

function watchGame(game: GameRef, button: HTMLElement) {
  opener = button;
  const { id, question, shared } = place.value;
  places.go({ id, question, shared, game });
}

watch(place, async (now, before) => {
  await nextTick();
  if (now.game) {
    window.scrollTo(0, now.scroll ?? 0);
    return;
  }
  // Seen before: the page is where it was left.
  if (now.scroll !== null) window.scrollTo(0, now.scroll);
  else toLast("instant");
  if (resultOf(now) === "") {
    if (writing) form.value?.focus();
    // The button that led here is gone.
    else if (before.game || resultOf(before) !== "") title.value?.focus({ preventScroll: true });
    writing = false;
  } else if (before.game && opener?.isConnected && resultOf(now) === resultOf(before)) {
    opener.focus({ preventScroll: true });
  }
  // Opened from the start: what was pressed is gone.
  else if (resultOf(before) === "") toComposer();
});

/** Goes on with an example, in the same conversation. */
async function suggest(text: string) {
  // One that had to be asked moves the page by itself, if it is still on screen.
  if (!(await example(text))) return;
  await nextTick();
  toLast(smooth());
  toComposer();
}

watch(asking, async (now) => {
  if (now === null || now.id !== place.value.id) return;
  await nextTick();
  toLast(smooth());
  toComposer();
});
</script>

<template>
  <!-- A replay needs the height: its own head takes the bar's place. -->
  <header v-if="!place.game" class="topbar">
    <nav class="nav" :aria-label="t('page.main')">
      <button v-if="talk" class="back-link" type="button" data-home @click="places.home()">
        <ControlIcon name="back" :size="20" /> {{ t("page.back")
        }}<span class="word">&nbsp;{{ t("page.toStart") }}</span>
      </button>
      <a class="wordmark" :href="home()" @click.exact.prevent="places.home()">cblolz</a>
      <span v-if="!talk" class="nav-links">
        <a :href="pageLink('about')">{{ t("page.about") }}</a>
        <a class="nav-connect" :href="pageLink('connect')">{{ t("page.connect") }}</a>
        <LanguageLink />
        <a class="nav-github" :href="GITHUB_URL" rel="noopener">GitHub</a>
      </span>
      <!-- The button holds the edge: the label beside it changes width with every question. -->
      <span class="nav-end">
        <StatusBadge :status="shown" />
        <button
          v-if="talk"
          class="btn-link new-question"
          type="button"
          data-new
          @click="askAnother"
        >
          {{ t("page.newQuestion") }}
        </button>
      </span>
    </nav>
  </header>
  <main class="page" :class="{ talking: talk }" :hidden="place.game !== null">
    <section class="frame hero" aria-labelledby="hero-title" :hidden="talk !== null">
      <h1 id="hero-title" ref="title" class="hero-title" tabindex="-1">{{ t("page.title") }}</h1>
      <p class="hero-lead">{{ t("page.lead") }}</p>
      <AskForm id="question" ref="form" v-model="question" :busy :cooldown @submit="submit()" />
      <Suggestions :asked @ask="example" @open="open" @clear="forget" />
    </section>
    <Faq :hidden="talk !== null" />
    <section v-if="talk" id="conversation" ref="conversation" :aria-label="t('page.conversation')">
      <h1 class="visually-hidden">{{ name }}</h1>
      <article v-for="(turn, i) in talk.turns" :key="turn.key" class="turn">
        <h2 class="said">{{ turn.typed ?? turn.question }}</h2>
        <Answer
          class="frame"
          :question="turn.question"
          :typed="turn.typed"
          :response="turn.response"
          :from="turn.from"
          :options
          @watch-game="watchGame"
        >
          <!-- What to ask instead, until something else is asked. -->
          <WhatWorks
            v-if="isRefusal(turn.response) && !talk.tail && i === talk.turns.length - 1"
            @ask="suggest"
          />
        </Answer>
      </article>
      <article v-if="talk.tail" class="turn">
        <h2 v-if="talk.tail.question" class="said">{{ talk.tail.question }}</h2>
        <div class="frame">
          <LoadingState
            v-if="talk.tail.is === 'loading'"
            :key="talk.tail.phase"
            :phase="talk.tail.phase"
          />
          <template v-else>
            <ErrorState :error="talk.tail.error" :cooldown />
            <WhatWorks v-if="talk.tail.error.code === 'NO_VALID_SQL'" @ask="suggest" />
          </template>
        </div>
      </article>
    </section>
    <!-- Here before the answer is: screen readers only tell what changes in a region they know. -->
    <p class="visually-hidden" role="status">{{ latest }}</p>
  </main>
  <!-- As wide as the window, so out of the page's column. -->
  <div v-if="continues" class="dock" :hidden="place.game !== null">
    <AskForm id="follow-up" ref="composer" v-model="more" :busy :cooldown @submit="follow()" />
  </div>
  <!-- A replay takes the screen on its own (three columns and a map need the whole width). -->
  <main v-if="place.game" id="replay-screen" class="replay-screen" tabindex="-1">
    <ReplayScreen
      :key="place.depth"
      :game="place.game"
      :over-answer="talk !== null"
      :options
      @back="places.back()"
    />
  </main>
</template>
