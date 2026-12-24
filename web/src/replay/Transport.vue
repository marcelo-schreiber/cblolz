<!-- The controls: play, jump between events, the time slider, the speed and the way to the video.
     Fixed to the bottom edge on stacked layouts, with the clock and the lead. -->
<script setup lang="ts">
import { computed } from "vue";
import { clock, num, signedK } from "../format";
import { keyAction, type KeyAction } from "./keys";
import type { Timeline } from "./timeline";
import { describe, goldLead, video } from "./words";
import ControlIcon from "./ControlIcon.vue";
import Digits from "./Digits.vue";
import type { Playback } from "./use-playback";

const { timeline, playback } = defineProps<{
  timeline: Timeline;
  playback: Playback;
  spoken: string;
}>();
const emit = defineEmits<{ action: [action: KeyAction] }>();

const t = computed(() => playback.t);
const lead = computed(() => goldLead(timeline, t.value));
const last = computed(() => timeline.lastEvent(t.value));
const vod = computed(() => video(timeline, t.value));
const valueText = computed(() => {
  const ahead = lead.value
    ? `${lead.value.team} na frente por ${num(Math.round(lead.value.by))} de ouro`
    : "ouro igual";
  return `${clock(t.value)} de ${clock(timeline.duration)}; ${ahead}`;
});

function onKeydown(e: KeyboardEvent) {
  const action = keyAction("slider", e);
  if (!action) return;
  e.preventDefault();
  emit("action", action);
}
</script>

<template>
  <div class="transport" role="group" aria-label="Controles do replay">
    <p class="now" aria-hidden="true">
      <b><Digits :text="clock(t)" /></b>
      <span v-if="lead">{{ lead.team }} <Digits :text="signedK(lead.by)" /></span>
      <span v-else>ouro igual</span>
      <span v-if="last" class="last">{{ clock(last.t) }} {{ describe(timeline, last) }}</span>
    </p>
    <div class="bar">
      <button class="play" @click="playback.toggle()">
        <span :class="{ off: playback.playing }"
          ><ControlIcon name="play" :size="12" /> Assistir</span
        >
        <span :class="{ off: !playback.playing }"
          ><ControlIcon name="pause" :size="12" /> Pausar</span
        >
      </button>
      <button class="step" aria-label="Evento anterior" @click="emit('action', 'previous')">
        <ControlIcon name="previous" /><span class="word">&nbsp;Evento</span>
      </button>
      <button class="step" aria-label="Próximo evento" @click="emit('action', 'next')">
        <span class="word">Evento&nbsp;</span><ControlIcon name="next" />
      </button>
      <input
        type="range"
        min="0"
        :max="timeline.duration"
        step="1"
        :value="Math.round(t)"
        aria-label="Tempo da partida"
        :aria-valuetext="valueText"
        @input="playback.seek(($event.currentTarget as HTMLInputElement).valueAsNumber)"
        @keydown="onKeydown"
      />
      <button
        class="speed"
        :title="`Velocidade: ${playback.speed}× o tempo real (toque para mudar)`"
        @click="playback.cycleSpeed()"
      >
        <span class="word">Velocidade&nbsp;</span>{{ playback.speed }}×
      </button>
      <a
        v-if="vod"
        class="vod"
        :href="vod.href"
        target="_blank"
        rel="noopener"
        :title="
          vod.atMoment
            ? 'Abre a transmissão neste momento; pausas no jogo podem deslocar alguns segundos'
            : 'Abre o vídeo do jogo'
        "
        >YouTube <ControlIcon name="external" /><span class="visually-hidden">
          {{
            vod.atMoment ? "neste momento (abre em nova aba)" : "(vídeo do jogo, abre em nova aba)"
          }}</span
        ></a
      >
    </div>
    <p class="visually-hidden" aria-live="polite">{{ spoken }}</p>
  </div>
</template>

<style scoped>
.transport {
  padding: 8px 10px;
  background: var(--color-panel);
  border: 1px solid var(--color-gold-4);
}
/* One line of fixed parts; only the last event, at its end, gives way. */
.now {
  display: none;
  gap: 10px;
  margin: 0 0 6px;
  font: 600 14px/1.3 var(--font-ui);
  color: var(--color-ink-2);
  white-space: nowrap;
}
.now b {
  color: var(--color-hex);
}
.last {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--color-gold-1);
}
.bar {
  display: flex;
  align-items: center;
  gap: 10px;
}
button {
  padding: 8px 14px;
  font: 700 14px/1 var(--font-ui);
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-gold-1);
  background: #141b22;
  border: 1px solid var(--color-gold-3);
  cursor: pointer;
}
button:hover {
  background: var(--color-panel-raised);
}
/* Both labels share one cell, the other one invisible: the button is always as wide as the longer
   one, so switching never moves the bar. */
.play {
  display: inline-grid;
  align-content: center;
  justify-content: center;
  white-space: nowrap;
  border-color: var(--color-hex);
}
.play > span {
  grid-area: 1 / 1;
  justify-self: center;
}
.play > .off {
  visibility: hidden;
}
input {
  flex: 1;
  min-width: 0;
  accent-color: var(--color-hex);
}
/* The way to the real broadcast: filled in the action color, the one solid control. */
.vod {
  padding: 9px 16px;
  font: 700 14px/1 var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  text-decoration: none;
  white-space: nowrap;
  color: var(--color-void);
  background: var(--color-hex);
  border: 1px solid var(--color-hex);
}
.vod:hover {
  background: var(--color-ink);
  border-color: var(--color-ink);
}

@media (max-width: 1279px) {
  .transport {
    position: fixed;
    inset: auto 0 0;
    z-index: 8;
    padding-bottom: max(8px, env(safe-area-inset-bottom));
    border-width: 1px 0 0;
  }
  .now {
    display: flex;
  }
  .bar {
    flex-wrap: wrap;
  }
  input {
    order: 1;
    flex-basis: 100%;
    height: 28px;
  }
}
/* One row of buttons on phones: the arrows keep their names for screen readers. */
@media (max-width: 760px) {
  .word {
    display: none;
  }
  .bar {
    gap: 6px;
  }
  button,
  .vod {
    min-width: 44px;
    min-height: 44px;
    padding: 6px 9px;
    font-size: 13px;
    letter-spacing: 0.02em;
  }
  .play {
    flex: 1;
  }
  .vod {
    display: flex;
    align-items: center;
    gap: 6px;
  }
}
/* Short viewports (400% zoom, landscape phones): fixed bars would leave no room. */
@media (max-height: 500px) {
  .transport {
    position: static;
  }
}
@media (min-width: 1280px) {
  .transport {
    grid-area: tr;
  }
}
@media (min-width: 1280px) and (min-height: 860px) {
  .transport {
    margin-bottom: -10px;
    border-bottom: 0;
  }
}
</style>
