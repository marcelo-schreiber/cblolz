<!-- "Gráfico" and "Dados" as tabs (the APG tabs pattern: arrows, Home and End move between them).
     The chart draws the rows; the slot is the same rows as a table. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef } from "vue";
import ControlIcon from "../replay/ControlIcon.vue";
import type { AnswerData, AnswerHeatMap } from "../answer";
import type { ResolvedChart } from "../chart/resolve";

/** `title` names the downloaded image, as text on a canvas. */
const { chart } = defineProps<{
  /** What is drawn: a chart of the rows, or the heat map they count. */
  chart: ResolvedChart | { type: "map"; heat: AnswerHeatMap; data: AnswerData };
  title: string;
  answer: string;
  count: number;
}>();
const emit = defineEmits<{ failed: [] }>();

const NAMES = { bar: "barras", line: "linha", pie: "pizza", scatter: "dispersão" };
const map = computed(() => (chart.type === "map" ? chart : null));
const plain = computed(() => (chart.type === "map" ? null : chart));

type Tab = "chart" | "data";
const tab = ref<Tab>("chart");
const tabs = useTemplateRef("tabs");
const plot = useTemplateRef<{ download(question: string): void }>("plot");

const AnswerChart = shallowRef<typeof import("../chart/AnswerChart.vue").default>();
const HeatMap = shallowRef<typeof import("../chart/HeatMap.vue").default>();
onMounted(() =>
  (map.value
    ? import("../chart/HeatMap.vue").then((code) => (HeatMap.value = code.default))
    : import("../chart/AnswerChart.vue").then((code) => (AnswerChart.value = code.default))
  ).catch(() => emit("failed")),
);

async function onKeydown(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const other = tab.value === "chart" ? "data" : "chart";
  const keys: Record<string, Tab> = {
    ArrowLeft: other,
    ArrowRight: other,
    Home: "chart",
    End: "data",
  };
  const next = keys[event.key];
  if (!next) return;
  event.preventDefault();
  tab.value = next;
  await nextTick();
  tabs.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
}
</script>

<template>
  <section class="result-block result-tabs">
    <div class="tabs-row">
      <div ref="tabs" class="tabs" role="tablist" aria-label="Ver como" @keydown="onKeydown">
        <button
          v-for="which in ['chart', 'data'] as const"
          :id="`tab-${which}`"
          :key="which"
          role="tab"
          type="button"
          :aria-controls="`panel-${which}`"
          :aria-selected="tab === which"
          :tabindex="tab === which ? 0 : -1"
          @click="tab = which"
        >
          <template v-if="which === 'chart'"
            ><template v-if="plain"
              >Gráfico <span class="chart-kind">de {{ NAMES[plain.type] }}</span></template
            ><template v-else>Mapa <span class="chart-kind">de calor</span></template></template
          >
          <template v-else>Dados ({{ count }})</template>
        </button>
      </div>
      <button
        class="btn-link"
        type="button"
        data-download
        :hidden="tab !== 'chart'"
        @click="plot?.download(title)"
      >
        <ControlIcon name="download" /> Baixar imagem
      </button>
    </div>
    <div id="panel-chart" role="tabpanel" aria-labelledby="tab-chart" :hidden="tab !== 'chart'">
      <component :is="AnswerChart" v-if="AnswerChart && plain" ref="plot" :chart="plain" :answer />
      <component
        :is="HeatMap"
        v-else-if="HeatMap && map"
        ref="plot"
        :heat="map.heat"
        :data="map.data"
      />
      <div v-else class="chart-wait"></div>
    </div>
    <div id="panel-data" role="tabpanel" aria-labelledby="tab-data" :hidden="tab !== 'data'">
      <slot></slot>
    </div>
  </section>
</template>
