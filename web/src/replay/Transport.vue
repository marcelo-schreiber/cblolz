<!-- The controls: play, jump between events, the time slider, the speed and the way to the video.
     Fixed to the bottom edge on stacked layouts, with the clock and the lead. -->
<script setup lang="ts">
import { computed } from "vue";
import { t as say } from "../i18n";
import { clock } from "../format";
import type { GameEvent } from "./parse";
import { keyAction, type KeyAction } from "./keys";
import type { Timeline } from "./timeline";
import { describe, timeText, video } from "./words";
import ControlIcon from "./ControlIcon.vue";
import Digits from "./Digits.vue";
import type { Playback } from "./use-playback";

const { timeline, playback } = defineProps<{
  timeline: Timeline;
  playback: Playback;
  /** The event to name: under the mouse, just jumped to, or the latest. */
  named: GameEvent | null;
  spoken: string;
}>();
const emit = defineEmits<{ seek: [t: number]; action: [action: KeyAction] }>();

const t = computed(() => playback.t);
const vod = computed(() => video(timeline, t.value));
function onKeydown(e: KeyboardEvent) {
  const action = keyAction("slider", e);
  if (!action) return;
  e.preventDefault();
  emit("action", action);
}
</script>

<template>
  <div class="transport" role="group" :aria-label="say('replay.controls')">
    <div class="bar">
      <!-- One line: the clock and the event have their room from the start. -->
      <p class="now" aria-hidden="true">
        <span
          ><b><Digits :text="clock(t)" /></b> / {{ clock(timeline.duration) }}</span
        >
        <span v-if="named" class="event"
          ><small>{{ say(named.t > t ? "replay.next" : "replay.play") }}</small>
          {{ clock(named.t) }} · {{ describe(timeline, named) }}</span
        >
      </p>
      <button class="play" @click="playback.toggle()">
        <span :class="{ off: playback.playing }"
          ><ControlIcon name="play" :size="12" /> {{ say("replay.watch") }}</span
        >
        <span :class="{ off: !playback.playing }"
          ><ControlIcon name="pause" :size="12" /> {{ say("replay.pause") }}</span
        >
      </button>
      <button
        class="step"
        :aria-label="say('replay.previousEvent')"
        @click="emit('action', 'previous')"
      >
        <ControlIcon name="previous" /><span class="word"
          >&nbsp;{{ say("replay.previousWord") }}</span
        >
      </button>
      <button class="step" :aria-label="say('replay.nextEvent')" @click="emit('action', 'next')">
        <span class="word">{{ say("replay.nextWord") }}&nbsp;</span><ControlIcon name="next" />
      </button>
      <span class="scrub">
        <span class="track">
          <!-- Where the plays are, for who drags the slider. -->
          <i
            v-for="(e, i) in timeline.markers"
            :key="i"
            :class="[timeline.sideOf(e.team_id), { kill: e.event_type === 'kill' }]"
            :style="{ left: `${(e.t / timeline.duration) * 100}%` }"
          ></i>
        </span>
        <input
          type="range"
          min="0"
          :max="timeline.duration"
          step="1"
          :value="Math.round(t)"
          :aria-label="say('replay.matchTime')"
          :aria-valuetext="timeText(timeline, t)"
          @input="emit('seek', ($event.currentTarget as HTMLInputElement).valueAsNumber)"
          @keydown="onKeydown"
        />
      </span>
      <button
        class="speed"
        :title="say('replay.speedTip', { speed: playback.speed })"
        @click="playback.cycleSpeed()"
      >
        <span class="word">{{ say("replay.speed") }}&nbsp;</span>{{ playback.speed }}×
        <ControlIcon name="choose" :size="12" />
      </button>
      <a
        v-if="vod"
        class="vod"
        :href="vod.href"
        target="_blank"
        rel="noopener"
        :title="say(vod.atMoment ? 'replay.vodMoment' : 'replay.vodGame')"
        >YouTube <ControlIcon name="external" /><span class="visually-hidden">
          {{ say(vod.atMoment ? "replay.vodMomentNote" : "replay.vodGameNote") }}</span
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
/* The latest event gives way at its end; the buttons never move. */
.now {
  order: 1;
  flex: 1;
  display: flex;
  gap: 20px;
  min-width: 0;
  margin: 0 10px;
  font: 600 16px/1.3 var(--font-ui);
  color: var(--color-ink-2);
  white-space: nowrap;
}
.now b {
  color: var(--color-hex);
}
small {
  font-size: 14px;
  color: var(--color-ink-2);
}
.event {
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
.speed,
.vod {
  order: 2;
}
.scrub {
  position: relative;
  flex: 1;
}
/* Over the slider: blue side's plays above its line, red side's below. The thumb's center never
   reaches the slider's ends. */
.track {
  position: absolute;
  inset: 0 7px;
  pointer-events: none;
}
.track i {
  position: absolute;
  top: 0;
  width: 2px;
  height: 5px;
  background: var(--color-blue);
}
.track .red {
  top: auto;
  bottom: 0;
  background: var(--color-red);
}
.track i:not(.kill) {
  width: 4px;
  margin-left: -1px;
}
/* The gold chart under it is the slider. */
@media (min-width: 1280px) {
  .scrub {
    display: none;
  }
}
button {
  padding: 8px 14px;
  font: 700 14px/1 var(--font-ui);
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-gold-1);
  background: var(--color-field);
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
  color: var(--color-void);
  background: var(--color-hex);
  border-color: var(--color-hex);
}
.play:hover {
  background: var(--color-ink);
  border-color: var(--color-ink);
}
.play > span {
  grid-area: 1 / 1;
  justify-self: center;
}
.play > .off {
  visibility: hidden;
}
input {
  display: block;
  width: 100%;
  height: 22px;
  margin: 0;
  accent-color: var(--color-hex);
}
/* Firefox's own track is white even on dark pages. */
@supports selector(::-moz-range-track) {
  input {
    appearance: none;
    background: none;
  }
}
input::-moz-range-track,
input::-moz-range-progress {
  height: 6px;
  background: var(--color-line-2);
}
input::-moz-range-progress {
  background: var(--color-hex);
}
input::-moz-range-thumb {
  width: 14px;
  height: 14px;
  background: var(--color-gold-1);
  border: 2px solid var(--color-hex);
  border-radius: 50%;
}
/* The way to the real broadcast: the action color, outlined (playing here is the solid one). */
.vod {
  padding: 9px 16px;
  font: 700 14px/1 var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  text-decoration: none;
  white-space: nowrap;
  color: var(--color-hex);
  border: 1px solid var(--color-hex);
}
.vod:hover {
  background: var(--color-hex-wash);
}

@media (max-width: 1279px) {
  .transport {
    position: fixed;
    inset: auto 0 0;
    z-index: 8;
    padding-block: 6px max(8px, env(safe-area-inset-bottom));
    border: 0;
    border-top: 2px solid var(--color-gold-3);
  }
  .now {
    order: -1;
    flex-basis: 100%;
    gap: 14px;
    margin: 0;
    font-size: 14px;
  }
  .bar {
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .scrub {
    order: -1;
    flex-basis: 100%;
  }
}
/* One row of buttons on phones: the arrows keep their names for screen readers. */
@media (max-width: 760px) {
  .word {
    display: none;
  }
  /* The clock beside the slider; the list over the bar says what happened. */
  .now {
    flex: 0 0 104px;
  }
  .event {
    display: none;
  }
  .scrub {
    flex: 1 0 calc(100% - 110px);
  }
  .bar {
    gap: 6px;
  }
  /* Room for a finger; the line and the plays stay in its middle. */
  input {
    height: 44px;
  }
  .track {
    inset: 11px 7px;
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
