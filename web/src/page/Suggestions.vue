<!-- Under the box: examples, or the visitor's own questions once this browser has asked something.
     Each example is a question of the evals (api/evals/dataset.yaml). -->
<script setup lang="ts">
defineProps<{
  /** The visitor's questions, newest first (their text is the visitor's). */
  asked: string[];
  /** A question is running. */
  busy: boolean;
  /** The API asked to wait: a saved answer still opens, as it costs nothing. */
  waiting: boolean;
}>();
const emit = defineEmits<{ ask: [question: string]; open: [question: string]; clear: [] }>();

const EXAMPLES = [
  ["Títulos de cada time", "Quantos títulos cada time ganhou desde 2022?"],
  [
    "Dragões x torres de cada time",
    "Qual a relação entre a média de dragões e a média de torres por jogo de cada time no split 2 de 2026?",
  ],
  [
    "Duração dos jogos por ano",
    "Qual foi a duração média dos jogos, em minutos, em cada ano de 2022 a 2026?",
  ],
  ["Gume do Infinito mais rápido", "Quem comprou o Gume do Infinito mais rápido em 2024?"],
  [
    "Quem vence com 5 mil de ouro aos 15",
    "Qual a taxa de vitória, em porcentagem, de quem tinha 5 mil de ouro de vantagem aos 15 minutos em 2026?",
  ],
] as const;
</script>

<template>
  <div id="examples" :hidden="asked.length > 0">
    <h2 id="examples-title" class="section-title">Exemplos</h2>
    <ul class="examples-list" aria-labelledby="examples-title">
      <li v-for="[label, question] in EXAMPLES" :key="label">
        <button
          class="example"
          type="button"
          :data-example="question"
          :disabled="busy || waiting"
          @click="emit('ask', question)"
        >
          {{ label }}
        </button>
      </li>
    </ul>
  </div>
  <div id="history" :hidden="asked.length === 0">
    <h2 id="history-title" class="section-title">Suas perguntas</h2>
    <ul class="examples-list" aria-labelledby="history-title">
      <li v-for="question in asked" :key="question">
        <button
          class="example"
          type="button"
          data-history
          :disabled="busy"
          @click="emit('open', question)"
        >
          <span class="example-text">{{ question }}</span>
        </button>
      </li>
    </ul>
    <p class="history-foot">
      <button id="history-clear" class="btn-link" type="button" @click="emit('clear')">
        Apagar
      </button>
    </p>
  </div>
</template>
