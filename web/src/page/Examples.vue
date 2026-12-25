<!-- Questions to start from. Each one is a question of the evals (api/evals/dataset.yaml). -->
<script setup lang="ts">
import ExampleArt from "./ExampleArt.vue";

defineProps<{ disabled: boolean }>();
const emit = defineEmits<{ ask: [question: string] }>();

const EXAMPLES = [
  ["bars", "Quantos títulos tem cada time?", "Quantos títulos cada time ganhou desde 2022?"],
  [
    "points",
    "Quem faz mais dragões e torres?",
    "Qual a relação entre a média de dragões e a média de torres por jogo de cada time no split 2 de 2026?",
  ],
  [
    "line",
    "Os jogos estão mais curtos?",
    "Qual foi a duração média dos jogos, em minutos, em cada ano de 2022 a 2026?",
  ],
  [
    "games",
    "Quem fecha o Gume mais rápido?",
    "Quem comprou o Gume do Infinito mais rápido em 2024?",
  ],
  [
    "pie",
    "5 mil de ouro aos 15 garante a vitória?",
    "Qual a taxa de vitória, em porcentagem, de quem tinha 5 mil de ouro de vantagem aos 15 minutos em 2026?",
  ],
] as const;
</script>

<template>
  <ul class="examples-list examples-five" aria-label="Exemplos">
    <li v-for="[shape, label, question] in EXAMPLES" :key="label">
      <button
        class="example"
        type="button"
        :data-example="question"
        :disabled
        @click="emit('ask', question)"
      >
        <ExampleArt :shape />
        {{ label }}
      </button>
    </li>
  </ul>
</template>
