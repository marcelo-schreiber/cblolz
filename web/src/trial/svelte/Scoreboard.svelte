<!-- The score bar in team colors: gold, objectives, dragons and names around the kills and the clock. -->
<script lang="ts">
  import { clock, compact, num, signedK } from "../../replay/format";
  import { dragonName } from "../shared/dragons";
  import type { Side, Timeline } from "../shared/timeline";
  import { counters, goldLead, plural } from "../shared/words";
  import Digits from "./Digits.svelte";
  import DragonIcon from "./DragonIcon.svelte";

  let { timeline, t }: { timeline: Timeline; t: number } = $props();

  const tally = $derived({ blue: timeline.tallyAt("blue", t), red: timeline.tallyAt("red", t) });
  const lead = $derived(goldLead(timeline, t));

  /** The phone's version of the numbers: up to three short lines. */
  function lines(side: Side): string[] {
    const { gold, dragons, count } = tally[side];
    const words = counters(timeline, tally[side]).map((c) => ({ ...c, text: `${c.n} ${c.word}` }));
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

{#snippet numbers(side: Side)}
  {const towers = $derived(tally[side].count("tower"))}
  <span class="stat">
    <span><b>{num(tally[side].gold)}</b> ouro</span>
    <span><b>{towers}</b> {plural(towers, "torre", "torres")}</span>
    {#each counters(timeline, tally[side]) as { type, n, word } (type)}
      <span><b>{n}</b> {word}</span>
    {/each}
  </span>
{/snippet}

{#snippet dragons(side: Side)}
  {const taken = $derived(tally[side].dragons)}
  <span class="drakes">
    {#each taken as subtype, i (i)}
      <span title={dragonName(subtype)}><DragonIcon {subtype} size={18} /></span>
    {/each}
    <span class="visually-hidden">
      {taken.length ? `, dragões: ${taken.map(dragonName).join(", ")}` : ""}
    </span>
  </span>
{/snippet}

{#snippet name(side: Side)}
  <span class="side">
    <span class="name">{timeline.teamName(side)}</span>
    {#if timeline.teamName(side) === timeline.game.winner}
      <span class="won"><span class="visually-hidden">,&nbsp;</span>Vitória</span>
    {/if}
  </span>
{/snippet}

{#snippet ahead(side: Side, by: string)}
  {#if side === "blue"}<span class="to" aria-hidden="true">◂&nbsp;</span>{/if}
  <span class="who">{timeline.teamName(side)}&nbsp;</span>
  <Digits text={by} />
  {#if side === "red"}<span class="to" aria-hidden="true">&nbsp;▸</span>{/if}
{/snippet}

<div class="hud-top" role="group" aria-label="Placar" style:--drakes={timeline.mostDragons()}>
  <div class="team blue">
    {@render numbers("blue")}{@render dragons("blue")}{@render name("blue")}
  </div>
  <div class="center">
    <div class="kills">
      <span class="b"><Digits text={String(tally.blue.count("kill"))} /></span>
      <span>
        <span aria-hidden="true">⚔</span><span class="visually-hidden">&nbsp;a&nbsp;</span>
      </span>
      <span class="r">
        <Digits text={String(tally.red.count("kill"))} /><span class="visually-hidden">
          &nbsp;em abates
        </span>
      </span>
    </div>
    <div class="clock"><Digits text={clock(t)} /></div>
    <div class="lead">
      <span>
        {#if lead}{@render ahead(lead.side, signedK(lead.by))}{:else}ouro igual{/if}
      </span>
      <!-- The widest the lead gets, per side: it holds the score's width. -->
      <span class="ghost" aria-hidden="true">ouro igual</span>
      <span class="ghost" aria-hidden="true">{@render ahead("blue", "+88,8k")}</span>
      <span class="ghost" aria-hidden="true">{@render ahead("red", "+88,8k")}</span>
    </div>
  </div>
  <div class="team red">
    {@render name("red")}{@render dragons("red")}{@render numbers("red")}
  </div>
  <p class="mini">
    {#each ["blue", "red"] as const as side (side)}
      <span class={side}>
        <span class="visually-hidden">{timeline.teamName(side)}: </span>
        {#each lines(side) as line, i (i)}<span class="line">{line}</span>{/each}
      </span>
    {/each}
  </p>
</div>

<style>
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
  /* The winner's name has a gold tag under it from the start (the bar is tall enough). */
  .side {
    display: grid;
    gap: 5px;
    min-width: 0;
    justify-items: start;
  }
  .team.blue .side {
    justify-items: end;
  }
  .name {
    min-width: 0;
    padding: 4px 10px;
    color: var(--color-void);
    background: var(--side);
  }
  .won {
    padding: 2px 8px;
    font: 700 13px/1.2 var(--font-ui);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-void);
    background: var(--color-gold-2);
  }

  /* Each number is right-aligned in its own column: words and neighbors stay put. */
  .stat {
    display: grid;
    flex: none;
    grid-template-columns: 6.2em 4.8em;
    gap: 2px 10px;
    font: 600 14px/1.3 var(--font-ui);
    letter-spacing: 0;
    text-align: left;
    color: var(--color-ink-2);
    white-space: nowrap;
  }
  .stat b {
    display: inline-block;
    min-width: 1.2em;
    font-weight: 700;
    text-align: right;
    color: var(--color-gold-1);
  }
  .stat > :nth-child(odd) b {
    min-width: 3.7em;
  }

  /* Room for every dragon of the game from the start (--drakes, the side with more), filled from
     the team's name outwards. */
  .drakes {
    display: flex;
    flex: none;
    gap: 3px;
    width: calc(var(--drakes, 0) * 21px);
    height: 18px;
  }
  .team.blue .drakes {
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
    .stat {
      display: none;
    }
    .mini {
      display: flex;
    }
    .team {
      gap: 8px;
      padding: 8px;
      font-size: 16px;
    }
    /* Closer together: the names need the width. */
    .drakes {
      gap: 1px;
      width: calc(var(--drakes, 0) * 19px);
    }
    .center {
      padding: 6px 10px;
    }
    .kills {
      font-size: 26px;
    }
  }
  /* Phones: names only; the lines under them count the dragons. */
  @media (max-width: 600px) {
    .drakes {
      display: none;
    }
  }
  /* The lead points at the side ahead instead of naming it (the names need the width); screen
     readers still get the name. */
  @media (max-width: 480px) {
    .team {
      padding: 8px 4px;
      font-size: 14px;
    }
    .name {
      padding: 3px 6px;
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
