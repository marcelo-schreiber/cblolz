<!-- "Assistir ao jogo", or "Assistir ao lance (m:ss)" for a play. -->
<script setup lang="ts">
import { computed } from "vue";
import type { GameRef } from "../answer";
import { clock } from "../chart/chart-format";

/** `short`: in a table's row. */
const { game, short } = defineProps<{ game: GameRef; short?: boolean }>();
const emit = defineEmits<{ open: [game: GameRef, button: HTMLElement] }>();

const label = computed(() =>
  game.t === null ? "Assistir ao jogo" : `Assistir ao lance (${clock(game.t)})`,
);
const text = computed(() => {
  if (!short) return label.value;
  return game.t === null ? "Assistir" : `Lance ${clock(game.t)}`;
});
</script>

<template>
  <button
    class="btn-replay"
    type="button"
    data-replay
    :aria-label="`${label}: ${game.label}`"
    @click="emit('open', game, $event.currentTarget as HTMLElement)"
  >
    {{ text }}
  </button>
</template>
