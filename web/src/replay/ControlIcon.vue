<!-- Decorative: the button's words or label say what it does. -->
<script setup lang="ts">
import { CONTROL, type ControlName } from "../control-icons";

const { size = 14 } = defineProps<{ name: ControlName; size?: number }>();
</script>

<template>
  <svg
    :viewBox="`0 0 ${CONTROL[name].box} ${CONTROL[name].box}`"
    :width="size"
    :height="size"
    aria-hidden="true"
    focusable="false"
  >
    <path fill="currentColor" fill-rule="evenodd" :d="CONTROL[name].d" />
  </svg>
</template>

<style scoped>
svg {
  flex: none;
  vertical-align: -2px;
}
</style>
