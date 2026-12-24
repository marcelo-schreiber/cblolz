<!-- League's icon of a kill, a building or a monster. Decorative: the words beside it name it. -->
<script setup lang="ts">
import { eventIcon } from "./event-icons";

const { subtype = null, size = 16 } = defineProps<{
  type: string;
  subtype?: string | null;
  size?: number;
}>();
</script>

<template>
  <img :src="eventIcon(type, subtype)" :width="size" :height="size" alt="" draggable="false" />
</template>

<style scoped>
img {
  flex: none;
  vertical-align: -3px;
}
</style>
