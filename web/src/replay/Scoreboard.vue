<!-- The score bar in team colors: gold, objectives, dragons and names around the kills and the clock. -->
<script setup lang="ts">
import { computed } from "vue";
import { clock, compact, signedK } from "../format";
import type { Side, Timeline } from "./timeline";
import { counters, goldLead, plural } from "./words";
import ControlIcon from "./ControlIcon.vue";
import Digits from "./Digits.vue";
import EventIcon from "./EventIcon.vue";
import ScoreDragons from "./ScoreDragons.vue";
import ScoreNumbers from "./ScoreNumbers.vue";
import ScoreTeam from "./ScoreTeam.vue";

const { timeline, t } = defineProps<{ timeline: Timeline; t: number }>();

const SIDES = ["blue", "red"] as const;
const tally = computed(() => ({
  blue: timeline.tallyAt("blue", t),
  red: timeline.tallyAt("red", t),
}));
const lead = computed(() => goldLead(timeline, t));

/** The phone's version of the numbers: up to three short lines. */
function lines(side: Side): string[] {
  const { gold, dragons, count } = tally.value[side];
  const words = counters(timeline, tally.value[side]).map((c) => ({
    ...c,
    text: `${c.n} ${c.word}`,
  }));
  const towers = count("tower");
  return [
    [`${compact(gold)} ouro`, `${towers} ${plural(towers, "torre", "torres")}`],
    [
      `${dragons.length} ${plural(dragons.length, "dragão", "dragões")}`,
      ...words.filter((c) => c.type === "baron").map((c) => c.text),
    ],
    words.filter((c) => c.type !== "baron").map((c) => c.text),
  ]
    .filter((line) => line.length > 0)
    .map((line) => line.join(", "));
}
</script>

<template>
  <div
    class="hud-top"
    role="group"
    aria-label="Placar"
    :style="{ '--drakes': timeline.mostDragons() }"
  >
    <div class="team blue">
      <ScoreNumbers :timeline :tally="tally.blue" />
      <ScoreDragons class="from-name" :taken="tally.blue.dragons" />
      <ScoreTeam :timeline side="blue" />
    </div>
    <div class="center">
      <div class="kills">
        <span class="b"><Digits :text="String(tally.blue.count('kill'))" /></span>
        <span
          ><EventIcon type="kill" :size="24" /><span class="visually-hidden"
            >&nbsp;a&nbsp;</span
          ></span
        >
        <span class="r"
          ><Digits :text="String(tally.red.count('kill'))" /><span class="visually-hidden"
            >&nbsp;em abates</span
          ></span
        >
      </div>
      <div class="clock"><Digits :text="clock(t)" /></div>
      <div class="lead">
        <span v-if="lead"
          ><span v-if="lead.side === 'blue'" class="to"
            ><ControlIcon name="left" :size="11" />&nbsp;</span
          ><span class="who">{{ lead.team }}&nbsp;</span><Digits :text="signedK(lead.by)" /><span
            v-if="lead.side === 'red'"
            class="to"
            >&nbsp;<ControlIcon name="right" :size="11" /></span
        ></span>
        <span v-else>ouro igual</span>
        <!-- The widest the lead gets, per side: it holds the score's width. -->
        <span class="ghost" aria-hidden="true">ouro igual</span>
        <span v-for="side in SIDES" :key="side" class="ghost" aria-hidden="true"
          ><span class="to"><ControlIcon name="left" :size="11" />&nbsp;</span
          ><span class="who">{{ timeline.teamName(side) }}&nbsp;</span><Digits text="+88,8k"
        /></span>
      </div>
    </div>
    <div class="team red">
      <ScoreTeam :timeline side="red" />
      <ScoreDragons :taken="tally.red.dragons" />
      <ScoreNumbers :timeline :tally="tally.red" />
    </div>
    <p class="mini">
      <span v-for="side in SIDES" :key="side" :class="side">
        <span class="visually-hidden">{{ timeline.teamName(side) }}: </span>
        <span v-for="(line, i) in lines(side)" :key="i" class="line">{{ line }}</span>
      </span>
    </p>
  </div>
</template>

<style scoped>
.hud-top {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: stretch;
  border: 1px solid var(--color-gold-4);
  border-bottom-color: var(--color-gold-3);
  background: var(--color-void);
}

/* Each half is tinted and underlined with its side's color. */
.team {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 18px;
  font: 700 22px/1 var(--font-display);
  letter-spacing: 0.04em;
  color: var(--color-gold-1);
}
.team.blue {
  --side: var(--color-blue);
  justify-content: flex-end;
  background: #3aa0ff26;
  box-shadow: inset 0 -3px 0 var(--side);
}
.team.red {
  --side: var(--color-red);
  background: #ff465526;
  box-shadow: inset 0 -3px 0 var(--side);
}
/* Filled from the team's name outwards. */
.from-name {
  flex-direction: row-reverse;
}

.center {
  text-align: center;
  padding: 8px 22px;
  background: var(--color-panel);
  border-inline: 1px solid var(--color-gold-4);
}
.kills {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 10px;
  font: 700 34px/1 var(--font-ui);
  color: var(--color-gold-1);
}
/* Room for two digits a side: the swords stay in the middle. */
.kills .b,
.kills .r {
  min-width: 1.12em;
}
.kills .b {
  text-align: right;
  color: var(--color-blue);
}
.kills .r {
  text-align: left;
  color: var(--color-red);
}
.clock {
  font: 700 18px/1 var(--font-ui);
  color: var(--color-hex);
}
/* The texts that take turns share one cell, as wide as the widest of them. */
.lead {
  display: inline-grid;
  justify-items: center;
  font: 600 13px/1.4 var(--font-ui);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  color: var(--color-ink-2);
}
.lead > * {
  grid-area: 1 / 1;
  display: flex;
}
.ghost {
  visibility: hidden;
}
.to {
  display: none;
  color: var(--color-gold-2);
}

/* Up to three lines per side that never wrap: the bar (and the map under it) keeps its height. */
.mini {
  display: none;
  grid-column: 1 / -1;
  justify-content: space-between;
  gap: 8px;
  margin: 0;
  padding: 6px 10px;
  font: 600 13px/1.35 var(--font-ui);
  border-top: 1px solid var(--color-gold-5);
}
.mini > span {
  min-width: 0;
}
.mini .blue {
  color: var(--color-blue);
}
.mini .red {
  color: var(--color-red);
  text-align: right;
}
.line {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (min-width: 761px) {
  .hud-top {
    grid-area: hud;
  }
}
@media (max-width: 1279px) {
  .mini {
    display: flex;
  }
  .team {
    gap: 8px;
    padding: 8px;
    font-size: 16px;
  }
  .center {
    padding: 6px 10px;
  }
  .kills {
    font-size: 26px;
  }
}
/* The lead points at the side ahead instead of naming it (the names need the width); screen
   readers still get the name. */
@media (max-width: 480px) {
  .team {
    padding: 8px 4px;
    font-size: 14px;
  }
  .who {
    position: absolute;
    width: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .to {
    display: inline;
  }
}
</style>
