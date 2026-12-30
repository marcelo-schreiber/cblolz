<!-- The screen a replay takes: its title, the way back and the game, once it loads. -->
<script setup lang="ts">
import { computed, onMounted, shallowRef, useTemplateRef } from "vue";
import { t } from "../i18n";
import type { GameRef } from "../answer";
import { gameName } from "../format";
import { fetchReplay, type AskError } from "../api";
import { addressOf } from "../links";
import ControlIcon from "../replay/ControlIcon.vue";
import type { Replay } from "../replay/parse";
import ErrorState from "./ErrorState.vue";
import LoadingState from "./LoadingState.vue";
import ShareButton from "./ShareButton.vue";
import type { PageOptions } from "./use-asking";

const { game, options } = defineProps<{
  game: GameRef;
  /** The way back leads to an answer, not to the start (who came by a link). */
  overAnswer: boolean;
  options: PageOptions;
}>();
const emit = defineEmits<{ back: [] }>();

const error = shallowRef<AskError | null>(null);
const loaded = shallowRef<{
  Replay: typeof import("../replay/Replay.vue").default;
  replay: Replay;
}>();

/** A link does not bring the game's name: the game does. */
const label = computed(() => {
  const loadedGame = loaded.value?.replay.game;
  const teams = loadedGame ? `${loadedGame.blue_team} x ${loadedGame.red_team}` : "";
  return gameName(game.label || loadedGame?.label || teams);
});
const link = async () => addressOf({ game });

const back = useTemplateRef("back");
onMounted(async () => {
  back.value!.focus({ preventScroll: true });
  // The replay's code (it brings PixiJS along) and the game, at the same time.
  const [outcome, code] = await Promise.all([
    fetchReplay(game.id, options),
    import("../replay/Replay.vue").catch(() => null),
  ]);
  if (!outcome.ok) error.value = outcome.error;
  else if (code) loaded.value = { Replay: code.default, replay: outcome.replay };
  else {
    const message = t("error.replay");
    error.value = { kind: "network", code: "BAD_RESPONSE", message };
  }
});
</script>

<template>
  <section aria-labelledby="replay-title">
    <h1 id="replay-title" class="visually-hidden">Replay: {{ label }}</h1>
    <div class="replay-head">
      <button ref="back" class="back-link" type="button" data-back @click="emit('back')">
        <ControlIcon name="back" :size="20" /> {{ t("page.back")
        }}<span class="word">&nbsp;{{ t(overAnswer ? "page.toAnswer" : "page.toStart") }}</span>
      </button>
      <p class="replay-name" aria-hidden="true">
        <!-- Phones leave the teams to the score. -->
        <span v-if="label.includes(' · ')" class="teams">{{ label.split(" · ")[0] }} · </span
        >{{ label.includes(" · ") ? label.split(" · ").slice(1).join(" · ") : label }}
      </p>
      <ShareButton :link :title="label" />
      <span class="wordmark" aria-hidden="true">cblolz</span>
    </div>
    <component :is="loaded.Replay" v-if="loaded" :replay="loaded.replay" :game />
    <ErrorState v-else-if="error" class="replay-wait" :error />
    <LoadingState v-else class="replay-wait" :question="label" phase="replay" />
  </section>
</template>
