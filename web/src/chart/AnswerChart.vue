<!-- The answer's chart (Chart.js): drawn from the rows, read with the mouse, a tap or the arrow
     keys, and saved as an image. Loaded only by visitors who ask something. -->
<script setup lang="ts">
import { useElementSize } from "@vueuse/core";
import Chart from "chart.js/auto";
import { computed, onBeforeUnmount, ref, useId, useTemplateRef, watch } from "vue";
import { t } from "../i18n";
import { columnLabel } from "../format";
import { credit, save, titleLines } from "./card";
import { COLORS, drawing } from "./options";
import type { ResolvedChart } from "./resolve";

const { chart, answer } = defineProps<{ chart: ResolvedChart; answer: string }>();

const title = (column: number) => columnLabel(chart.columns[column]!);
const summary = t("chart.by", { y: chart.y.map(title).join(", "), x: title(chart.x) });

/** Several answers share the page. */
const help = useId();
const box = useTemplateRef("box");
const canvas = useTemplateRef("canvas");
let plot: Chart | undefined;

/** Known once the box is measured. Hidden (another tab, a replay is open), it keeps the last one. */
const narrow = ref<boolean>();
const { width } = useElementSize(box);
watch(width, (now) => {
  if (now > 0) narrow.value = now < (chart.type === "pie" ? 480 : 720);
});
const drawn = computed(() => drawing(chart, narrow.value ?? false, answer));
watch(
  drawn,
  ({ config }) => {
    plot?.destroy();
    plot = new Chart(canvas.value!, config);
  },
  { flush: "post" },
);
onBeforeUnmount(() => plot?.destroy());

/* ---------- the arrow keys ---------- */

/** Announced for the keyboard only: the mouse shows the tooltip silently. */
const spoken = ref("");
let at = -1;

function onKeydown(event: KeyboardEvent) {
  if (!plot || event.altKey || event.ctrlKey || event.metaKey) return;
  const points = plot
    .getSortedVisibleDatasetMetas()
    .flatMap((meta) =>
      meta.data.map((element, index) => ({ element, datasetIndex: meta.index, index })),
    );
  // Each point of a scatter on its own, from left to right; elsewhere every series at one place.
  const stops =
    chart.type === "scatter"
      ? points.sort((a, b) => a.element.x - b.element.x).map((point) => [point])
      : points
          .filter((point) => point.datasetIndex === 0)
          .map(({ index }) => points.filter((point) => point.index === index));
  const next = {
    ArrowRight: at + 1,
    ArrowDown: at + 1,
    ArrowLeft: at - 1,
    ArrowUp: at - 1,
    Home: 0,
    End: stops.length - 1,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  at = Math.max(0, Math.min(stops.length - 1, next));
  point(stops[at]);
  const { title, body } = plot.tooltip!;
  spoken.value = [...title, ...body.flatMap((part) => part.lines)].filter(Boolean).join(", ");
}

/** Shows the tooltip of these points, or none. */
function point(elements: { datasetIndex: number; index: number }[] = []) {
  plot?.setActiveElements(elements);
  plot?.tooltip?.setActiveElements(elements, { x: 0, y: 0 });
  plot?.update();
}

function onBlur() {
  at = -1;
  point();
}

/* ---------- "Baixar imagem" ---------- */

/**
 * Saves the chart as a card to share: the question, what is plotted, the chart and the source (the
 * data's license asks for it). Drawn again at one width, so a phone's image is the same.
 */
async function download(question: string) {
  await document.fonts.ready;
  const { config, height } = drawing(chart, false, answer);
  const { options = {} } = config;
  const card = new Chart(
    Object.assign(document.createElement("canvas"), { width: 1200, height: height + 220 }),
    {
      ...config,
      options: {
        ...options,
        responsive: false,
        // Some phones refuse a canvas over ~16 million pixels.
        devicePixelRatio: height > 3000 ? 1 : 2,
        layout: { padding: { top: 32, left: 40, right: 40, bottom: 64 } },
        plugins: {
          ...options.plugins,
          title: {
            display: true,
            align: "start",
            text: titleLines(question),
            color: COLORS.text,
            font: { size: 30, weight: 700 },
          },
          subtitle: {
            display: true,
            align: "start",
            text: summary,
            font: { size: 18 },
            padding: { bottom: 20 },
          },
        },
      },
      plugins: [
        {
          id: "card",
          beforeDraw({ ctx, width, height }) {
            ctx.fillStyle = COLORS.panel;
            ctx.fillRect(0, 0, width, height);
            ctx.fillStyle = COLORS.muted;
            ctx.font = "600 14px Rajdhani, sans-serif";
            ctx.textAlign = "left";
            ctx.fillText(credit(), 40, height - 28);
          },
        },
      ],
    },
  );
  save(card.toBase64Image());
  card.destroy();
}
defineExpose({ download });
</script>

<template>
  <div
    ref="box"
    class="chart-box"
    :class="chart.type"
    :style="{ height: `${drawn.height}px` }"
    tabindex="0"
    role="group"
    :aria-roledescription="t('chart.role')"
    :aria-label="t('chart.label', { summary })"
    :aria-describedby="help"
    @keydown="onKeydown"
    @blur="onBlur"
  >
    <canvas ref="canvas" aria-hidden="true"></canvas>
  </div>
  <p :id="help" class="visually-hidden">{{ t("chart.help") }}</p>
  <p class="visually-hidden" aria-live="polite">{{ spoken }}</p>
</template>
