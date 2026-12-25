<!-- "Gráfico" and "Dados" as tabs (the APG tabs pattern: arrows, Home and End move between them).
     The chart draws the rows; the slot is the same rows as a table. -->
<script setup lang="ts">
import { nextTick, onMounted, ref, shallowRef, useTemplateRef } from "vue";
import ControlIcon from "../replay/ControlIcon.vue";
import type { ResolvedChart } from "../chart/resolve";

/** `title` names the downloaded image, as text on a canvas. */
defineProps<{ chart: ResolvedChart; title: string; answer: string; count: number }>();
const emit = defineEmits<{ failed: [] }>();

const NAMES = { bar: "barras", line: "linha", pie: "pizza", scatter: "dispersão" };

type Tab = "chart" | "data";
const tab = ref<Tab>("chart");
const tabs = useTemplateRef("tabs");
const plot = useTemplateRef<{ download(question: string): void }>("plot");

const AnswerChart = shallowRef<typeof import("../chart/AnswerChart.vue").default>();
onMounted(() =>
  import("../chart/AnswerChart.vue")
    .then((code) => (AnswerChart.value = code.default))
    .catch(() => emit("failed")),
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
            >Gráfico <span class="chart-kind">de {{ NAMES[chart.type] }}</span></template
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
      <component :is="AnswerChart" v-if="AnswerChart" ref="plot" :chart :answer />
      <div v-else class="chart-wait"></div>
    </div>
    <div id="panel-data" role="tabpanel" aria-labelledby="tab-data" :hidden="tab !== 'data'">
      <slot></slot>
    </div>
  </section>
</template>
