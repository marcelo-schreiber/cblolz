<!-- The shape an example's answer takes, as a small flat drawing. Not real data, and decorative: the
     words beside it say what is asked. -->
<script setup lang="ts">
defineProps<{ shape: "bars" | "points" | "line" | "games" | "pie" }>();
</script>

<template>
  <svg class="example-art" viewBox="0 0 112 56" aria-hidden="true" focusable="false">
    <template v-if="shape === 'bars'">
      <path class="fill" d="M4 5h100v12H4zM4 22h58v12H4zM4 39h32v12H4z" />
      <path class="edge" d="M104 5v12M62 22v12M36 39v12" />
    </template>
    <template v-else-if="shape === 'points'">
      <path class="axis" d="M8 4v46h100" />
      <path class="dot" d="M26 40h.01M44 34h.01M56 22h.01M70 28h.01M80 14h.01M98 18h.01" />
    </template>
    <template v-else-if="shape === 'line'">
      <path class="axis" d="M8 4v46h100" />
      <path class="edge" d="M16 30 36 14l22 12 22-2 22 14" />
      <path class="dot" d="M16 30h.01M36 14h.01M58 26h.01M80 24h.01M102 38h.01" />
    </template>
    <!-- The replay's map: both teams on it, ready to play. -->
    <template v-else-if="shape === 'games'">
      <path class="fill" d="M4 3h50v50H4z" />
      <path class="river" d="M10 9q14 4 19 19t19 19" />
      <path class="blue" d="M13 44h.01M19 32h.01M28 42h.01" />
      <path class="red" d="M45 12h.01M38 22h.01M30 13h.01" />
      <path class="play" d="M70 14l26 14-26 14z" />
    </template>
    <template v-else>
      <path class="fill" d="M56 28V4a24 24 0 1 1-22.800 16.600z" />
      <path class="slice" d="M53 25V1a24 24 0 0 0-22.800 16.600z" />
    </template>
  </svg>
</template>
