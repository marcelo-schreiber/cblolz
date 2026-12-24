<!-- The screen a replay takes: its title, the way back and the game, once it loads. -->
<script setup lang="ts">
import { onMounted, shallowRef, useTemplateRef } from "vue";
import type { GameRef } from "../answer";
import { fetchReplay, type AskError } from "../api";
import ControlIcon from "../replay/ControlIcon.vue";
import type { Replay } from "../replay/parse";
import ErrorState from "./ErrorState.vue";
import LoadingState from "./LoadingState.vue";
import type { PageOptions } from "./use-asking";

const { game, options } = defineProps<{ game: GameRef; options: PageOptions }>();
const emit = defineEmits<{ back: [] }>();

const error = shallowRef<AskError | null>(null);
const loaded = shallowRef<{
  Replay: typeof import("../replay/Replay.vue").default;
  replay: Replay;
}>();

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
    const message = "Não consegui abrir o jogo.";
    error.value = { kind: "network", code: "BAD_RESPONSE", message };
  }
});
</script>

<template>
  <section aria-labelledby="replay-title">
    <h1 id="replay-title" class="visually-hidden">Replay: {{ game.label }}</h1>
    <button ref="back" class="replay-back-link" type="button" data-back @click="emit('back')">
      <ControlIcon name="back" :size="16" /> Voltar à resposta
    </button>
    <component :is="loaded.Replay" v-if="loaded" :replay="loaded.replay" :game />
    <ErrorState v-else-if="error" class="replay-wait" :error />
    <LoadingState v-else class="replay-wait" :question="game.label" phase="replay" />
  </section>
</template>
