<!-- A player at time t: champion, level, K/D/A, items and CS. -->
<script setup lang="ts">
import { computed } from "vue";
import { lookup, t as say } from "../i18n";
import type { Kda, PlayerAt, Timeline } from "./timeline";

const { now } = defineProps<{ timeline: Timeline; now: PlayerAt; kda: Kda; t: number }>();

const player = computed(() => now.player);
</script>

<template>
  <article class="card" :class="{ dead: now.dead }">
    <span class="face">
      <img :src="timeline.championImage(player)" :alt="player.champion" />
      <span v-if="now.dead" class="dead-tag">{{ say("replay.dead") }}</span>
      <span class="lvl"
        ><span class="visually-hidden">{{ say("replay.level") }}&nbsp;</span>{{ now.level }}</span
      >
    </span>
    <span class="nm">
      <span class="who"
        >{{ player.nickname }}
        <small>{{ lookup("roles", player.role) ?? player.role }}</small></span
      >
      <span class="kda">
        <span aria-hidden="true">{{ kda.k }}/{{ kda.d }}/{{ kda.a }}</span>
        <span class="visually-hidden">
          {{ kda.k }} {{ say("replay.kills", kda.k) }}, {{ kda.d }}
          {{ say("replay.deaths", kda.d) }}, {{ kda.a }}
          {{ say("replay.assists", kda.a) }}
        </span>
      </span>
    </span>
    <span class="its">
      <img
        v-for="(id, i) in timeline.itemsAt(player, t)"
        :key="i"
        :src="timeline.itemImage(id)"
        :alt="timeline.itemName(id)"
        :title="timeline.itemName(id)"
      />
      <span class="cs">{{ now.cs }} CS</span>
    </span>
  </article>
</template>

<style scoped>
.card {
  position: relative;
  display: grid;
  grid-template-columns: 48px 1fr;
  align-content: center;
  gap: 4px 10px;
  padding: 6px 8px;
  background: var(--color-panel);
  border-left: 4px solid var(--side);
}
.face {
  position: relative;
  grid-row: span 2;
  align-self: start;
}
.face img {
  display: block;
  width: 50px;
  height: 50px;
  color: transparent;
  border: 1px solid var(--color-gold-4);
}
/* Dead: only the portrait fades, and a visible tag says so (the text keeps its contrast). */
.dead .face img {
  opacity: 0.4;
  filter: grayscale(1);
}
.dead-tag {
  position: absolute;
  inset: 16px 0 auto;
  padding: 1px 0 2px;
  font: 700 13px/1 var(--font-ui);
  text-align: center;
  color: var(--color-void);
  background: var(--color-ink-2);
}
.lvl {
  position: absolute;
  right: -4px;
  bottom: -4px;
  min-width: 22px;
  padding: 2px;
  font: 700 13px/1 var(--font-ui);
  text-align: center;
  color: var(--color-gold-1);
  background: var(--color-void);
  border: 1px solid var(--color-gold-3);
}
.nm {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font: 700 16px/20px var(--font-ui);
  white-space: nowrap;
}
.who {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
small {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-ink-2);
}
.kda {
  flex: none;
  min-width: 58px;
  text-align: right;
  color: var(--color-gold-1);
}
/* Six items (a full build) and the CS on one line: buying never makes a card grow. */
.its {
  display: flex;
  gap: 2px;
  align-items: center;
  height: 28px;
}
.its img {
  flex: none;
  width: 28px;
  height: 28px;
  /* The name (alt) stays out of sight while the icon loads. */
  color: transparent;
  background: var(--color-field);
  border: 1px solid var(--color-gold-5);
}
@media (min-width: 1280px) and (max-width: 1399px) {
  .its img {
    width: 21px;
    height: 21px;
  }
}
/* Two rosters side by side on a phone, three short lines beside a smaller face. */
@media (max-width: 760px) {
  .card {
    grid-template-columns: 38px minmax(0, 1fr);
    gap: 3px 8px;
    padding: 5px;
  }
  .face img {
    width: 38px;
    height: 38px;
  }
  .nm {
    flex-direction: column;
    gap: 0;
    font-size: 14px;
    line-height: 17px;
  }
  .kda {
    text-align: left;
  }
  .its {
    gap: 1px;
    height: 20px;
  }
  .its img {
    width: 20px;
    height: 20px;
  }
  .its .cs {
    position: absolute;
    right: 6px;
    top: 23px;
    font-size: 14px;
  }
}
.cs {
  margin-left: auto;
  font: 600 15px/1 var(--font-ui);
  white-space: nowrap;
  color: var(--color-ink);
}
</style>
