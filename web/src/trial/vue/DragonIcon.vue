<!-- Decorative: the words beside it name the dragon. One silhouette per element, never color alone. -->
<script setup lang="ts">
import { dragonPath } from "../shared/dragons";
import { dragonColor } from "../shared/marks";

const { size = 14 } = defineProps<{ subtype: string | null; size?: number }>();
</script>

<template>
  <svg
    viewBox="0 0 16 16"
    :width="size"
    :height="size"
    :style="{ color: dragonColor(subtype) }"
    aria-hidden="true"
    focusable="false"
  >
    <path fill="currentColor" fill-rule="evenodd" :d="dragonPath(subtype)" />
  </svg>
</template>

<style scoped>
svg {
  flex: none;
}
</style>
