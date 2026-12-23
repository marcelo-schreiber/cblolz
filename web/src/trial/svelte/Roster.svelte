<!-- One team's five players at time t. -->
<script lang="ts">
  import type { Side, Timeline } from "../shared/timeline";
  import PlayerCard from "./PlayerCard.svelte";

  let { timeline, t, side }: { timeline: Timeline; t: number; side: Side } = $props();

  const kda = $derived(timeline.kdaAt(t));
  const players = $derived(timeline.playersAt(t).filter((p) => p.player.side === side));
</script>

<section class="roster {side}" aria-labelledby="roster-{side}">
  <h2 class="visually-hidden" id="roster-{side}">{timeline.teamName(side)}</h2>
  {#each players as now (now.player.nickname)}
    <PlayerCard {timeline} {now} {t} kda={kda.get(now.player.nickname)!} />
  {/each}
</section>

<style>
  .roster {
    display: grid;
    gap: 6px;
    align-content: start;
  }
  .blue {
    --side: var(--color-blue);
  }
  .red {
    --side: var(--color-red);
  }
  @media (max-width: 760px) {
    .roster {
      grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    }
  }
  @media (min-width: 761px) {
    .blue {
      grid-area: blue;
    }
    .red {
      grid-area: red;
    }
  }
  @media (min-width: 1280px) and (min-height: 860px) {
    .roster {
      min-height: 0;
    }
  }
</style>
