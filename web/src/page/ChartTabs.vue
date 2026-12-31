<!-- "Gráfico" and "Dados" as tabs (the APG tabs pattern: arrows, Home and End move between them).
     The chart draws the rows; the slot is the same rows as a table. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useId, useTemplateRef } from "vue";
import { t } from "../i18n";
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

const map = computed(() => (chart.type === "map" ? chart : null));
const plain = computed(() => (chart.type === "map" ? null : chart));

type Tab = "chart" | "data";
const tab = ref<Tab>("chart");
/** Several answers share the page. */
const id = useId();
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
      <div
        ref="tabs"
        class="tabs"
        role="tablist"
        :aria-label="t('chart.seeAs')"
        @keydown="onKeydown"
      >
        <button
          v-for="which in ['chart', 'data'] as const"
          :id="`${id}-tab-${which}`"
          :key="which"
          role="tab"
          type="button"
          :aria-controls="`${id}-panel-${which}`"
          :aria-selected="tab === which"
          :tabindex="tab === which ? 0 : -1"
          @click="tab = which"
        >
          <template v-if="which === 'chart'"
            >{{ t(plain ? "chart.chart" : "chart.map") }}
            <span class="chart-kind">{{ t(`chartKind.${chart.type}`) }}</span></template
          >
          <template v-else>{{ t("answer.dataCount", { n: count }) }}</template>
        </button>
      </div>
      <button
        class="btn-link"
        type="button"
        data-download
        :hidden="tab !== 'chart'"
        @click="plot?.download(title)"
      >
        <ControlIcon name="download" /> {{ t("chart.download") }}
      </button>
    </div>
    <div
      :id="`${id}-panel-chart`"
      role="tabpanel"
      :aria-labelledby="`${id}-tab-chart`"
      :hidden="tab !== 'chart'"
    >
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
    <div
      :id="`${id}-panel-data`"
      role="tabpanel"
      :aria-labelledby="`${id}-tab-data`"
      data-panel="data"
      :hidden="tab !== 'data'"
    >
      <slot></slot>
    </div>
  </section>
</template>
