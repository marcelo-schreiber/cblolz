<!-- A changing number with one cell per digit: Rajdhani has no tabular figures (its 1 is a third
     narrower), so without them everything around the number would tremble. Screen readers get the
     plain text. -->
<script lang="ts">
  let { text }: { text: string } = $props();
</script>

<span aria-hidden="true">
  {#each text as c, i (i)}{#if c >= "0" && c <= "9"}<i>{c}</i>{:else}{c}{/if}{/each}
</span><span class="visually-hidden">{text}</span>

<style>
  i {
    display: inline-block;
    width: 0.56em;
    font-style: normal;
    letter-spacing: 0;
    text-align: center;
  }
</style>
