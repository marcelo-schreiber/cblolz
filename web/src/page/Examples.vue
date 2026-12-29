<!-- Questions to start from. Each one is a question of the evals (api/evals/dataset.yaml). -->
<script setup lang="ts">
const { current = null } = defineProps<{
  disabled: boolean;
  /** The question on screen: its example leads nowhere new. */
  current?: string | null;
}>();
const emit = defineEmits<{ ask: [question: string] }>();

/** The label, the question and what its answer opens: said only when it always does (each was asked
    several times with the real LLM; one with a single number has nothing to say). */
const EXAMPLES: readonly (readonly [string, string, ("Gráfico" | "Replay")?])[] = [
  ["Quantos títulos tem cada time?", "Quantos títulos cada time ganhou desde 2022?", "Gráfico"],
  ["Qual foi o jogo mais longo?", "Qual foi o jogo mais longo entre 2022 e 2026?", "Replay"],
  [
    "Os jogos estão mais curtos?",
    "Qual foi a duração média dos jogos, em minutos, em cada ano de 2022 a 2026?",
    "Gráfico",
  ],
  [
    "Quem fecha o Gume mais rápido?",
    "Quem comprou o Gume do Infinito mais rápido em 2024?",
    "Replay",
  ],
  [
    "5 mil de ouro aos 15 garante a vitória?",
    "Qual a taxa de vitória, em porcentagem, de quem tinha 5 mil de ouro de vantagem aos 15 minutos em 2026?",
  ],
];
</script>

<template>
  <ul class="examples-list examples-five" aria-label="Exemplos">
    <li
      v-for="[label, question, opens] in EXAMPLES.filter((example) => example[1] !== current)"
      :key="label"
    >
      <button
        class="example"
        type="button"
        :data-example="question"
        :disabled
        @click="emit('ask', question)"
      >
        {{ label }}
        <span v-if="opens" class="example-opens">{{ opens }}</span>
      </button>
    </li>
  </ul>
</template>
