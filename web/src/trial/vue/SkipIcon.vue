<!-- In SVG: a bare ▶ next to "Assistir" read as a second play button. -->
<script setup lang="ts">
defineProps<{ to: "next" | "previous" }>();
</script>

<template>
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
    <path
      fill="currentColor"
      :d="to === 'next' ? 'M2 2l8 6-8 6zM11 2h3v12h-3z' : 'M14 2L6 8l8 6zM2 2h3v12H2z'"
    />
  </svg>
</template>

<style scoped>
svg {
  vertical-align: -2px;
}
</style>
