<!-- What one player bought, stop by stop, from the start of the game: each stop is a way to its
     moment. The items of the final build stand out. -->
<script setup lang="ts">
import { t as say } from "../i18n";
import { clock } from "../format";
import type { Player } from "./parse";
import type { Timeline } from "./timeline";

const { timeline, t } = defineProps<{ timeline: Timeline; t: number }>();
const emit = defineEmits<{ seek: [t: number] }>();
const player = defineModel<Player>({ required: true });
</script>

<template>
  <div class="items">
    <div class="players" role="group" :aria-label="say('replay.itemsOf')">
      <button
        v-for="p in timeline.players"
        :key="p.nickname"
        :class="p.side"
        :aria-pressed="p === player"
        :title="`${p.nickname} (${p.champion})`"
        @click="player = p"
      >
        <img :src="timeline.championImage(p)" :alt="`${p.nickname} (${p.champion})`" />
      </button>
    </div>
    <p class="who">
      {{ player.nickname }} <small>{{ player.champion }}</small>
      <small class="key"><i></i> {{ say("replay.finalBuild") }}</small>
    </p>
    <ol :aria-label="say('replay.purchases', { name: player.nickname })">
      <li v-for="stop in timeline.shopping(player)" :key="stop.t">
        <button class="stop" :class="{ later: stop.t > t }" @click="emit('seek', stop.t)">
          <span class="when">{{ clock(stop.t) }}</span>
          <span class="bought">
            <img
              v-for="({ id, kept }, i) in stop.items"
              :key="i"
              :class="{ kept }"
              :src="timeline.itemImage(id)"
              :alt="timeline.itemName(id)"
              :title="timeline.itemName(id)"
            />
          </span>
        </button>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.items {
  display: flex;
  flex-direction: column;
  gap: 8px;
  height: var(--rows, auto);
  padding-right: 10px;
}
button {
  padding: 0;
  background: none;
  border: 0;
  cursor: pointer;
}
img {
  display: block;
  color: transparent;
}
/* Blue side over red, top to support, as in the rosters. */
.players {
  display: grid;
  flex: none;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 4px;
}
.players button {
  display: grid;
  place-items: center;
  height: 38px;
  background: var(--color-panel);
  border-bottom: 3px solid var(--color-blue);
}
.players .red {
  border-color: var(--color-red);
}
.players img {
  width: 30px;
  height: 30px;
  border: 1px solid var(--color-gold-4);
}
.players button:hover {
  background: var(--color-panel-raised);
}
.players [aria-pressed="true"] {
  background: var(--color-hex-fill);
}
.players [aria-pressed="true"] img {
  border-color: var(--color-hex);
}
.who {
  display: flex;
  flex: none;
  gap: 6px;
  align-items: baseline;
  margin: 0;
  font: 700 16px/1.2 var(--font-ui);
  color: var(--color-gold-1);
  white-space: nowrap;
}
small {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-ink-2);
}
.key {
  margin-left: auto;
}
.key i {
  display: inline-block;
  width: 10px;
  height: 10px;
  border: 2px solid var(--color-gold-3);
}
ol {
  display: grid;
  flex: 1;
  gap: 4px;
  align-content: start;
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow: hidden auto;
  scrollbar-width: thin;
  scrollbar-color: var(--color-gold-4) var(--color-panel);
  list-style: none;
}
.stop {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 36px;
  padding: 4px 8px;
  text-align: left;
  font: 600 15px/1.1 var(--font-ui);
  color: var(--color-ink-2);
  background: var(--color-panel);
}
.stop:hover {
  background: var(--color-panel-raised);
}
/* Not bought yet at this point of the game. */
.later .bought {
  opacity: 0.45;
}
.bought {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
}
.bought img {
  width: 26px;
  height: 26px;
  background: var(--color-field);
  border: 1px solid var(--color-line-2);
}
.bought .kept {
  border: 2px solid var(--color-gold-3);
}
@media (max-width: 760px) {
  .items {
    padding: 0;
  }
  .players button,
  .stop {
    min-height: var(--target-min);
  }
  ol {
    overflow: visible;
  }
  .bought img {
    width: 30px;
    height: 30px;
  }
}
</style>
