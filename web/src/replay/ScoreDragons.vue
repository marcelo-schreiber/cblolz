<!-- The dragons a team has, as icons. -->
<script setup lang="ts">
import { t } from "../i18n";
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
      taken.length ? `, ${t("replay.dragons")}: ${taken.map(dragonName).join(", ")}` : ""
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
/* Mirrored: they start from the gold, or from the bar's edge under it. */
.red .drakes {
  justify-content: flex-end;
}
/* Closer together: the names need the width. */
@media (max-width: 1279px) {
  .drakes {
    gap: 1px;
    width: calc(var(--drakes, 0) * 19px);
  }
}
</style>
