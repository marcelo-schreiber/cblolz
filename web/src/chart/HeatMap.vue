<!-- Where on the map the plays of the answer happened: the map with the heat over it, and how many in
     each region beside it. Loaded only when an answer has one. -->
<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, useTemplateRef, watch } from "vue";
import { t } from "../i18n";
import type { AnswerData, AnswerHeatMap } from "../answer";
import { num } from "../format";
import { credit, save, titleLines } from "./card";
import { around, BANDS, MAP_IMAGE, paint, REACH, total } from "./heat";
import { COLORS } from "./options";

/** The row with the total, as the API and the English examples name it. */
const WHOLE = ["Mapa todo", "Whole map"];
const { heat, data } = defineProps<{ heat: AnswerHeatMap; data: AnswerData }>();

const all = total(heat);
/** The rows of the answer: a region, how many and which part of all. The last one is the total. */
const regions = computed(() =>
  data.rows.flatMap(([name, count, part]) =>
    typeof name === "string" && typeof count === "number" && typeof part === "number"
      ? WHOLE.includes(name)
        ? []
        : [{ name, count: num(count), part }]
      : [],
  ),
);
const most = computed(() => Math.max(...regions.value.map(({ part }) => part)));
const percent = (part: number) => `${num(part, 1)}%`;

const canvas = useTemplateRef("canvas");
const map = shallowRef<HTMLImageElement | null>(null);

/** Drawn at one size: the page scales it. */
const SIDE = 1080;
function draw() {
  const ctx = canvas.value?.getContext("2d");
  if (ctx) paint(ctx, heat, map.value, [0, 0, SIDE]);
}
onMounted(() => {
  draw();
  // Without the map the heat still shows, between the names of its corners.
  const image = new Image();
  image.crossOrigin = "anonymous"; // or the canvas could not be saved
  image.onload = () => (map.value = image);
  image.src = MAP_IMAGE;
});
watch(map, draw);

/* ---------- how many around a spot, with the mouse or a tap ---------- */

const spot = ref<{ x: number; y: number; count: number } | null>(null);
function point(event: PointerEvent) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width;
  const y = (event.clientY - box.top) / box.height;
  spot.value = { x, y, count: around(heat, x, y) };
}
function leave(event: PointerEvent) {
  // A finger leaves as soon as it lifts: what it asked for stays.
  if (event.pointerType === "mouse") spot.value = null;
}

/* ---------- "Baixar imagem" ---------- */

/** A card to share: the question, the map, the regions and the source. */
async function download(question: string) {
  await document.fonts.ready;
  const lines = titleLines(question);
  const top = 48 + lines.length * 38;
  const [width, side] = [1200, 640];
  const height = top + side + 72;
  const card = Object.assign(document.createElement("canvas"), {
    width: width * 2,
    height: height * 2,
  });
  const ctx = card.getContext("2d")!;
  ctx.scale(2, 2);
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(0, 0, width, height);
  const write = (text: string, x: number, y: number, size: number, color: string, weight = 600) => {
    ctx.font = `${weight} ${size}px Rajdhani, sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  };
  lines.forEach((line, i) => write(line, 40, 56 + i * 38, 30, COLORS.text, 700));
  paint(ctx, heat, map.value, [40, top, side]);
  write(t("heat.blueBase"), 48, top + side - 10, 16, COLORS.text);
  ctx.textAlign = "right";
  write(t("heat.redBase"), 40 + side - 8, top + 20, 16, COLORS.text);
  ctx.textAlign = "left";
  const [left, right] = [40 + side + 40, width - 40];
  regions.value.forEach(({ name, count, part }, i) => {
    const y = top + 24 + i * 66;
    write(name, left, y, 20, COLORS.text);
    ctx.textAlign = "right";
    write(`${count} · ${percent(part)}`, right, y, 20, COLORS.text, 700);
    ctx.textAlign = "left";
    ctx.fillStyle = "#1e2328";
    ctx.fillRect(left, y + 12, right - left, 8);
    ctx.fillStyle = BANDS[2]!;
    ctx.fillRect(left, y + 12, ((right - left) * part) / most.value, 8);
  });
  write(credit(), 40, height - 28, 14, COLORS.muted);
  save(card.toDataURL());
}
defineExpose({ download });
</script>

<template>
  <div class="heat">
    <figure>
      <div class="map" @pointermove="point" @pointerdown="point" @pointerleave="leave">
        <canvas
          ref="canvas"
          :width="SIDE"
          :height="SIDE"
          role="img"
          :aria-label="t('heat.label')"
        ></canvas>
        <span class="corner blue">{{ t("heat.blueBase") }}</span>
        <span class="corner red">{{ t("heat.redBase") }}</span>
        <svg v-if="spot" class="spot" viewBox="0 0 100 100" aria-hidden="true">
          <circle :cx="spot.x * 100" :cy="spot.y * 100" :r="REACH * 100" />
        </svg>
      </div>
      <figcaption>
        <span class="scale">
          {{ t("heat.less") }}
          <svg viewBox="0 0 100 10" aria-hidden="true">
            <rect
              v-for="(color, i) in BANDS"
              :key="color"
              :x="i * 20"
              width="19"
              height="10"
              :fill="color"
            />
          </svg>
          {{ t("heat.more") }}
        </span>
        <span class="here">{{
          spot
            ? t("heat.here", { n: num(spot.count), all: num(all) })
            : t("heat.total", { all: num(all) })
        }}</span>
      </figcaption>
    </figure>
    <ol :aria-label="t('heat.regions')">
      <li v-for="{ name, count, part } in regions" :key="name">
        <span class="name">{{ name }}</span>
        <span class="count"
          >{{ count }} <small>{{ percent(part) }}</small></span
        >
        <svg viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
          <rect :width="(part / most) * 100" height="1" />
        </svg>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.heat {
  display: grid;
  /* The map, its legend and the answer over it fit on a laptop's screen. */
  grid-template-columns: minmax(0, min(520px, 40svh)) minmax(0, 1fr);
  gap: var(--space-6);
  align-items: start;
}
figure {
  margin: 0;
}
.map {
  position: relative;
  aspect-ratio: 1;
  border: var(--line-width) solid var(--color-gold-5);
  cursor: crosshair;
}
canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.corner {
  position: absolute;
  padding: 0 var(--space-2);
  font: 700 var(--text-sm) / 1.6 var(--font-ui);
  color: var(--color-ink);
  background: var(--color-void);
  pointer-events: none;
}
.blue {
  left: 0;
  bottom: 0;
  border-left: var(--edge-width) solid var(--color-blue);
}
.red {
  right: 0;
  top: 0;
  border-right: var(--edge-width) solid var(--color-red);
}
.spot {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.spot circle {
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 0.4;
}
figcaption {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: var(--space-2);
  font: 600 var(--text-md) var(--font-ui);
  color: var(--color-ink-2);
}
.scale {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.scale svg {
  width: 100px;
  height: 10px;
}
.here {
  color: var(--color-ink);
}
ol {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: var(--space-1) var(--space-3);
  font: 600 var(--text-lg) var(--font-ui);
}
.count {
  font-weight: 700;
  text-align: right;
}
small {
  display: inline-block;
  min-width: 52px;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-ink-2);
}
li svg {
  grid-column: 1 / -1;
  width: 100%;
  height: 6px;
  background: var(--color-line);
}
li rect {
  fill: #d68a22;
}
@media (max-width: 900px) {
  .heat {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
  }
  /* The first region shows under it: there is a list. */
  figure {
    margin-inline: var(--space-4);
  }
}
</style>
