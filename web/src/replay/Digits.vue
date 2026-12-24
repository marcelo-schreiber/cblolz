<!-- A changing number with one cell per digit: Rajdhani has no tabular figures (its 1 is a third
     narrower), so without them everything around the number would tremble. Screen readers get the
     plain text. -->
<script setup lang="ts">
defineProps<{ text: string }>();
const isDigit = (c: string) => c >= "0" && c <= "9";
</script>

<template>
  <span aria-hidden="true"
    ><template v-for="(c, i) in text" :key="i"
      ><i v-if="isDigit(c)">{{ c }}</i
      ><template v-else>{{ c }}</template></template
    ></span
  ><span class="visually-hidden">{{ text }}</span>
</template>

<style scoped>
i {
  display: inline-block;
  width: 0.56em;
  font-style: normal;
  letter-spacing: 0;
  text-align: center;
}
</style>
