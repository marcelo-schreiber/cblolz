<!-- Events newest first under a line for now, each one a way to its moment (for keyboards and screen
     readers too). What is still to come waits behind a button on that line. -->
<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import { t as say } from "../i18n";
import { clock } from "../format";
import type { GameEvent } from "./parse";
import type { Timeline } from "./timeline";
import { deed, describe } from "./words";
import EventIcon from "./EventIcon.vue";
import KillFeedName from "./KillFeedName.vue";

const { timeline, t, events } = defineProps<{
  timeline: Timeline;
  t: number;
  /** In the game's order. */
  events: GameEvent[];
  /** Said when nothing happened yet. */
  none: string;
  /** Only kills: both champions instead of a sentence. */
  kills?: boolean;
}>();
const emit = defineEmits<{ show: [event: GameEvent] }>();

const past = computed(() => events.filter((e) => e.t <= t).reverse());
const coming = computed(() => events.filter((e) => e.t > t).reverse());
const all = ref(false);
/** Before the first event, the next ones say what to expect, in the game's order. */
const early = computed(() => past.value.length === 0 && !all.value);
const rows = computed(() => {
  if (early.value) return [null, ...events.filter((e) => e.t > t).slice(0, 6)];
  return [...(all.value ? coming.value : []), null, ...past.value];
});

const list = useTemplateRef("list");
/** Opened, the list keeps the line for now in sight, with the next events over it. */
async function toggle() {
  all.value = !all.value;
  await nextTick();
  const now = list.value!.querySelector<HTMLElement>(".now")!;
  list.value!.scrollTop = all.value ? now.offsetTop - 4 * now.offsetHeight : 0;
}
</script>

<template>
  <ol ref="list" class="list">
    <template v-for="e in rows" :key="e ? events.indexOf(e) : 'now'">
      <li v-if="e" :class="[timeline.sideOf(e.team_id), { next: e === coming.at(-1) }]">
        <span v-if="early && e === coming.at(-1)" class="soon"
          >{{ none }} {{ say("replay.next") }}:</span
        >
        <button
          class="row"
          :class="{ kills, later: e.t > t }"
          :title="describe(timeline, e)"
          :aria-current="Math.abs(e.t - t) < 1"
          @click="emit('show', e)"
        >
          <span class="when">{{ clock(e.t) }}</span>
          <span v-if="kills || e.event_type === 'kill'" class="visually-hidden"
            >{{ timeline.teamName(timeline.sideOf(e.team_id)) }}:&nbsp;</span
          >
          <template v-if="kills">
            <KillFeedName :timeline :nickname="e.killer" :otherwise="say('replay.execution')" />
            <span class="x"
              ><EventIcon type="kill" :size="12" /><span class="visually-hidden"
                >&nbsp;{{ say("replay.killed") }}&nbsp;</span
              ></span
            >
            <KillFeedName :timeline :nickname="e.victim" otherwise="" />
          </template>
          <template v-else>
            <EventIcon :type="e.event_type" :subtype="e.subtype" />
            <span class="what">{{
              e.event_type === "kill" ? deed(e) : describe(timeline, e)
            }}</span>
          </template>
        </button>
      </li>
      <li v-else class="now">
        <span>{{ say("replay.now") }} · {{ clock(t) }}</span>
        <button v-if="coming.length > 0" class="more" :aria-expanded="all" @click="toggle">
          {{ say(all ? "replay.hideComing" : "replay.showComing", { n: coming.length }) }}
        </button>
      </li>
    </template>
    <li v-if="past.length === 0 && coming.length === 0" class="none">{{ none }}</li>
  </ol>
</template>

<style scoped>
.list {
  position: relative;
  display: grid;
  gap: 4px;
  align-content: start;
  max-height: var(--rows, 338px);
  margin: 0;
  padding: 0 10px 0 0;
  overflow: hidden auto;
  scrollbar-width: thin;
  scrollbar-color: var(--color-gold-4) var(--color-panel);
  list-style: none;
}
/* Every row takes one line of the same height. The side shows in the color and in where the thick
   edge is (blue left, red right). */
.row {
  display: grid;
  grid-template-columns: 36px 16px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  width: 100%;
  height: var(--row, 34px);
  padding: 0 8px;
  text-align: left;
  font: 600 15px/1.1 var(--font-ui);
  color: var(--color-ink);
  background: var(--color-panel);
  border: 0;
  border-left: 4px solid var(--color-blue);
  cursor: pointer;
}
/* In columns: time, killer, victim. */
.row.kills {
  grid-template-columns: 36px minmax(0, 1fr) 14px minmax(0, 1fr);
}
.red .row {
  padding: 0 8px 0 12px;
  border-left: 0;
  border-right: 4px solid var(--color-red);
}
.row:hover,
.row[aria-current="true"] {
  background: var(--color-panel-raised);
}
/* Not yet at this point of the game: faded, but the next one stands out. */
.later {
  opacity: 0.7;
}
.next .later {
  opacity: 1;
  background: var(--color-hex-wash);
}
.soon {
  display: block;
  margin: 4px 0 8px;
  font: 600 14px/1.2 var(--font-ui);
  color: var(--color-ink-2);
}
.when {
  color: var(--color-ink-2);
}
.x {
  text-align: center;
  color: var(--color-gold-2);
}
.what {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.now,
.none {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--row, 34px);
  font: 700 15px/1 var(--font-ui);
}
.now {
  color: var(--color-hex);
  border-bottom: 2px solid var(--color-hex);
}
.none {
  font-weight: 600;
  color: var(--color-ink-2);
}
.more {
  align-self: stretch;
  padding: 0;
  font: 600 14px/1 var(--font-ui);
  color: var(--color-hex);
  background: none;
  border: 0;
  cursor: pointer;
}
.more:hover {
  text-decoration: underline;
}
/* The narrowest feed beside the map: the names need the room. */
@media (min-width: 1280px) and (max-width: 1439px) {
  .row.kills {
    gap: 5px;
  }
}
/* Under the map the page scrolls, not the list. */
@media (max-width: 760px) {
  .list {
    --row: var(--target-min);
    max-height: none;
    padding: 0;
  }
}
</style>
