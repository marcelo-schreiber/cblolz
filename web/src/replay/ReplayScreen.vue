<!-- The screen a replay takes: its title, the way back (app.ts listens to data-back) and the replay. -->
<script setup lang="ts">
import ControlIcon from "./ControlIcon.vue";
import Replay from "./Replay.vue";
import type { Timeline } from "./timeline";

defineProps<{ timeline: Timeline; start: number; label: string }>();
</script>

<template>
  <section aria-labelledby="replay-title">
    <h1 id="replay-title" class="visually-hidden">Replay: {{ label }}</h1>
    <button class="replay-back-link" type="button" data-back>
      <ControlIcon name="back" :size="16" /> Voltar à resposta
    </button>
    <Replay :timeline :start :label />
  </section>
</template>
