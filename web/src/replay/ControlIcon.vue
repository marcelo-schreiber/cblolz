<!-- The controls' icons as SVG paths, never text glyphs: those look different on every system. `back`
     is Material's arrow_back (Apache 2.0; MdArrowBack in react-icons) `share`
     its share, and `external` the League client's own. The client's play, pause and skip buttons exist only as 30 px pictures with a
     frame, so the same shapes are drawn here. Decorative: the button's words or label say what it
     does. -->
<script setup lang="ts">
const { size = 14 } = defineProps<{ name: keyof typeof CONTROL; size?: number }>();

/** `box`: the side of the square the path is drawn on. */
const CONTROL = {
  play: { box: 16, d: "M3 1.5 14 8 3 14.5z" },
  pause: { box: 16, d: "M3 2h3.5v12H3zM9.5 2H13v12H9.5z" },
  // With a bar: a bare triangle next to "Assistir" read as a second play button.
  next: { box: 16, d: "M2 2l8 6-8 6zM11 2h3v12h-3z" },
  previous: { box: 16, d: "M14 2L6 8l8 6zM2 2h3v12H2z" },
  // More than one value: the button steps through them.
  choose: { box: 16, d: "M8 1l4 5H4zM8 15l4-5H4z" },
  left: { box: 16, d: "M11 2 4 8l7 6z" },
  right: { box: 16, d: "M5 2l7 6-7 6z" },
  back: {
    box: 24,
    d: "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z",
  },
  close: {
    box: 16,
    d: "M3.400 2 8 6.600 12.600 2 14 3.400 9.400 8l4.600 4.600-1.400 1.400L8 9.400 3.400 14 2 12.600 6.600 8 2 3.400z",
  },
  download: {
    box: 16,
    d: "M7 1h2v7l2.500-2.500 1.400 1.400L8 11.800 3.100 6.900l1.400-1.400L7 8zM2 13h12v2H2z",
  },
  share: {
    box: 24,
    d: "M18 16.080c-.76 0-1.440.3-1.960.770L8.910 12.700a3.300 3.300 0 0 0 0-1.400l7.050-4.110A3 3 0 1 0 15 5c0 .24.040.470.090.7L8.040 9.810a3 3 0 1 0 0 4.380l7.120 4.160a2.820 2.820 0 0 0-.08.650 2.920 2.920 0 1 0 2.920-2.920z",
  },
  external: {
    box: 20,
    d: "M8 2H18V12H16V5.42L7.42 14 6.01 12.59 14.6 4H8zM2 6H9.77L7.77 8H4V16H12V12.25L14 10.25V18H2z",
  },
};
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
