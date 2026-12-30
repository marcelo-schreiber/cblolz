<!-- The draft in its order, as it is drawn on the broadcast: three bans a side and six picks, then two
     bans and four picks. The side shows as in the event list (blue left, red right). -->
<script setup lang="ts">
import { t } from "../i18n";
import type { DraftStep } from "./parse";
import type { Side, Timeline } from "./timeline";

const { timeline } = defineProps<{ timeline: Timeline }>();

const SIDES: Side[] = ["blue", "red"];
const { draft } = timeline;
const picks = draft.filter((step) => step.action === "pick");
const phases = [draft.slice(0, 12), draft.slice(12)].map((steps) => ({
  bans: (side: Side) => steps.filter((s) => s.action === "ban" && s.side === side),
  picks: steps.filter((s) => s.action === "pick"),
}));
const banned = (step: DraftStep) => step.champion ?? t("replay.lostBan");
</script>

<template>
  <div class="draft" tabindex="0" role="group" aria-label="Draft">
    <template v-for="(phase, i) in phases" :key="i">
      <div class="bans">
        <template v-for="side in SIDES" :key="side">
          <ul :class="side" :aria-label="`Bans, ${timeline.teamName(side)}`">
            <li v-for="(step, j) in phase.bans(side)" :key="j">
              <img
                v-if="step.ddragon_key"
                :src="timeline.championImage(step)"
                :alt="banned(step)"
                :title="banned(step)"
              />
              <span v-else class="visually-hidden">{{ banned(step) }}</span>
            </li>
          </ul>
          <span v-if="side === 'blue'" aria-hidden="true">Bans</span>
        </template>
      </div>
      <ol :start="picks.indexOf(phase.picks[0]!) + 1" :aria-label="t('replay.picks', { n: i + 1 })">
        <li v-for="step in phase.picks" :key="picks.indexOf(step)" class="pick" :class="step.side">
          <span class="n">{{ picks.indexOf(step) + 1 }}</span>
          <img :src="timeline.championImage(step)" alt="" />
          <span class="who">
            <b>{{ step.champion }}</b>
            <span class="visually-hidden">, {{ timeline.teamName(step.side) }}, </span>
            <small>{{ step.nickname }}</small>
          </span>
        </li>
      </ol>
    </template>
  </div>
</template>

<style scoped>
.draft {
  display: grid;
  gap: 8px;
  align-content: start;
  max-height: var(--rows, none);
  padding: 0 10px 0 0;
  overflow: hidden auto;
  scrollbar-width: thin;
  scrollbar-color: var(--color-gold-4) var(--color-panel);
}
ul,
ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
.bans {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  font: 600 14px/1 var(--font-ui);
  color: var(--color-ink-2);
}
.bans ul {
  display: flex;
  gap: 3px;
}
.bans .red {
  justify-content: flex-end;
}
.bans li {
  width: 28px;
  height: 28px;
  background: var(--color-field);
  border: 1px solid var(--color-line-2);
}
img {
  display: block;
  color: transparent;
}
/* Out of the game: grey, as a dead player's portrait. */
.bans img {
  width: 100%;
  height: 100%;
  filter: grayscale(1);
}
ol {
  display: grid;
  gap: 4px;
}
.pick {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 84%;
  height: 36px;
  padding: 0 8px;
  background: var(--color-panel);
  border-left: 4px solid var(--color-blue);
}
.pick.red {
  flex-direction: row-reverse;
  justify-self: end;
  text-align: right;
  border-left: 0;
  border-right: 4px solid var(--color-red);
}
.pick img {
  flex: none;
  width: 30px;
  height: 30px;
  border: 1px solid var(--color-gold-4);
}
.n {
  flex: none;
  width: 18px;
  font: 700 15px/1 var(--font-ui);
  text-align: center;
  color: var(--color-gold-2);
}
.who {
  display: grid;
  min-width: 0;
  font: 700 15px/1.05 var(--font-ui);
  color: var(--color-ink);
}
b,
small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
small {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-ink-2);
}
/* Beside the map the ten picks fit its height: one line each, as tall as there is room for. */
@media (min-width: 761px) {
  .draft {
    display: flex;
    flex-direction: column;
    gap: 6px;
    height: 100%;
  }
  .bans {
    flex: none;
  }
  ol {
    flex: 6 1 0;
    grid-auto-rows: minmax(24px, 1fr);
    min-height: 164px;
    max-height: 236px;
  }
  ol:last-child {
    flex-grow: 4;
    min-height: 108px;
    max-height: 156px;
  }
  .pick {
    height: auto;
  }
  .pick img {
    width: 24px;
    height: 24px;
  }
  .who {
    display: flex;
    gap: 6px;
    align-items: baseline;
  }
  .red .who {
    flex-direction: row-reverse;
  }
  b {
    flex: none;
  }
}
@media (max-width: 760px) {
  .draft {
    padding: 0;
  }
  .pick {
    width: 70%;
  }
  .bans li {
    width: 34px;
    height: 34px;
  }
}
</style>
