<!-- A champion's face and the player's name, on one line. -->
<script setup lang="ts">
import type { Timeline } from "./timeline";

defineProps<{ timeline: Timeline; nickname: string | null; otherwise: string }>();
</script>

<template>
  <span class="pl">
    <img
      v-if="timeline.player(nickname)"
      :src="timeline.championImage(timeline.player(nickname))"
      alt=""
    />
    <span>{{ nickname ?? otherwise }}</span>
  </span>
</template>

<style scoped>
.pl {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.pl > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
img {
  flex: none;
  width: 22px;
  height: 22px;
}
@media (min-width: 1280px) and (max-width: 1439px) {
  .pl {
    gap: 4px;
  }
  img {
    width: 20px;
    height: 20px;
  }
}
</style>
