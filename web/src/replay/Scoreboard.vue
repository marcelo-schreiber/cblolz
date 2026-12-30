<!-- The score bar in team colors: gold, objectives, dragons and names around the kills and the clock. -->
<script setup lang="ts">
import { computed } from "vue";
import { t as say } from "../i18n";
import { clock, signedK } from "../format";
import type { Timeline } from "./timeline";
import { goldLead } from "./words";
import ControlIcon from "./ControlIcon.vue";
import Digits from "./Digits.vue";
import EventIcon from "./EventIcon.vue";
import ScoreNumbers from "./ScoreNumbers.vue";
import ScoreTeam from "./ScoreTeam.vue";

const { timeline, t } = defineProps<{ timeline: Timeline; t: number }>();

const SIDES = ["blue", "red"] as const;
const tally = computed(() => ({
  blue: timeline.tallyAt("blue", t),
  red: timeline.tallyAt("red", t),
}));
const lead = computed(() => goldLead(timeline, t));
</script>

<template>
  <div
    class="hud-top"
    role="group"
    :aria-label="say('replay.score')"
    :style="{ '--drakes': timeline.mostDragons() }"
  >
    <div class="team blue">
      <ScoreNumbers :timeline :tally="tally.blue" />
      <ScoreTeam :timeline side="blue" />
    </div>
    <div class="center">
      <div class="kills">
        <span class="b">{{ tally.blue.count("kill") }}</span>
        <span
          ><EventIcon type="kill" :size="24" /><span class="visually-hidden"
            >&nbsp;{{ say("replay.scoreTo") }}&nbsp;</span
          ></span
        >
        <span class="r"
          >{{ tally.red.count("kill")
          }}<span class="visually-hidden">&nbsp;{{ say("replay.inKills") }}</span></span
        >
      </div>
      <div class="clock"><Digits :text="clock(t)" /></div>
      <div class="lead">
        <span v-if="lead" :class="lead.side"
          ><span v-if="lead.side === 'blue'" class="to"
            ><ControlIcon name="left" :size="11" />&nbsp;</span
          ><span class="who">{{ lead.team }}&nbsp;</span><Digits :text="signedK(lead.by)" /><span
            v-if="lead.side === 'red'"
            class="to"
            >&nbsp;<ControlIcon name="right" :size="11" /></span
        ></span>
        <span v-else>{{ say("replay.even") }}</span>
        <!-- The widest the lead gets, per side: it holds the score's width. -->
        <span class="ghost" aria-hidden="true">{{ say("replay.even") }}</span>
        <span v-for="side in SIDES" :key="side" class="ghost" aria-hidden="true"
          ><span class="to"><ControlIcon name="left" :size="11" />&nbsp;</span
          ><span class="who">{{ timeline.teamName(side) }}&nbsp;</span
          ><Digits :text="signedK(88_800)"
        /></span>
      </div>
    </div>
    <div class="team red">
      <ScoreTeam :timeline side="red" />
      <ScoreNumbers :timeline :tally="tally.red" />
    </div>
    <!-- Below the names where the bar is too narrow for both. -->
    <div class="mini">
      <span v-for="side in SIDES" :key="side" :class="side">
        <span class="visually-hidden">{{ timeline.teamName(side) }}: </span>
        <ScoreNumbers :timeline :tally="tally[side]" />
      </span>
    </div>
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
  justify-content: space-between;
  gap: 10px;
  padding: 10px 18px;
  font: 700 30px/1 var(--font-ui);
  color: var(--color-gold-1);
}
.team.blue {
  --side: var(--color-blue);
  background: #3aa0ff26;
  box-shadow: inset 0 -3px 0 var(--side);
}
.team.red {
  --side: var(--color-red);
  background: #ff465526;
  box-shadow: inset 0 -3px 0 var(--side);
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
  font: 700 16px/1.4 var(--font-ui);
  white-space: nowrap;
  color: var(--color-ink-2);
}
.lead > * {
  grid-area: 1 / 1;
  display: flex;
}
.lead .blue {
  color: var(--color-blue);
}
.lead .red {
  color: var(--color-red);
}
.ghost {
  visibility: hidden;
}
.to {
  display: none;
  color: var(--color-gold-2);
}

.mini {
  display: none;
  grid-column: 1 / -1;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 6px 10px;
  border-top: 1px solid var(--color-gold-5);
}
.mini > span {
  display: grid;
  gap: 4px;
  justify-items: start;
}
.mini > .red {
  justify-items: end;
  text-align: right;
}
@media (min-width: 761px) {
  .hud-top {
    grid-area: hud;
  }
}
@media (max-width: 1279px) {
  .mini {
    display: grid;
  }
  .team > :not(.side) {
    display: none;
  }
  .team.blue {
    justify-content: flex-end;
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
    padding: 8px;
    font-size: 17px;
    letter-spacing: 0;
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
