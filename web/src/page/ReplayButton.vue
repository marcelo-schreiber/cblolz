<!-- "Assistir ao jogo", or "Assistir ao lance (m:ss)" for a play. -->
<script setup lang="ts">
import { computed } from "vue";
import { t } from "../i18n";
import type { GameRef } from "../answer";
import { clock, gameName } from "../format";
import ControlIcon from "../replay/ControlIcon.vue";

/** `short`: in a table's row. */
const { game, short } = defineProps<{ game: GameRef; short?: boolean }>();
const emit = defineEmits<{ open: [game: GameRef, button: HTMLElement] }>();

const label = computed(() =>
  game.t === null ? t("watch.game") : t("watch.play", { time: clock(game.t) }),
);
const text = computed(() => {
  if (!short) return label.value;
  return game.t === null ? t("watch.gameShort") : t("watch.playShort", { time: clock(game.t) });
});
</script>

<template>
  <button
    class="btn-replay"
    type="button"
    data-replay
    :title="short ? label : undefined"
    :aria-label="`${label}: ${gameName(game.label)}`"
    @click="emit('open', game, $event.currentTarget as HTMLElement)"
  >
    <ControlIcon name="play" :size="11" />
    <span :class="{ 'btn-word': short && game.t === null }">{{ text }}</span>
  </button>
</template>
