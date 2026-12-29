<!-- The dragons a team has, as icons. -->
<script setup lang="ts">
import { dragonName } from "./event-icons";
import EventIcon from "./EventIcon.vue";

defineProps<{ taken: (string | null)[] }>();
</script>

<template>
  <span class="drakes">
    <span v-for="(subtype, i) in taken" :key="i" :title="dragonName(subtype)"
      ><EventIcon type="dragon" :subtype :size="22"
    /></span>
    <span class="visually-hidden">{{
      taken.length ? `, dragões: ${taken.map(dragonName).join(", ")}` : ""
    }}</span>
  </span>
</template>

<style scoped>
/* Room for every dragon of the game from the start (--drakes, the side with more). */
.drakes {
  display: flex;
  flex: none;
  gap: 3px;
  width: calc(var(--drakes, 0) * 25px);
  height: 22px;
}
/* Closer together: the names need the width. */
@media (max-width: 1279px) {
  .drakes {
    gap: 1px;
    width: calc(var(--drakes, 0) * 19px);
  }
}
/* On a line of their own: at the bar's edge, under the gold. */
@media (max-width: 480px) {
  .red .drakes {
    justify-content: flex-end;
  }
}
</style>
