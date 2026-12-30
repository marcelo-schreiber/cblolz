/**
 * The questions to start from: the label, the question and what its answer opens (said only when it
 * always does: each was asked several times with the real LLM; one with a single number has nothing
 * to say). Each one is a question of the evals (api/evals/dataset.yaml), and its answer is ready in
 * ready.json: a change here means running scripts/ready-answers.ts again.
 */
export const EXAMPLES: readonly (readonly [string, string, ("Gráfico" | "Replay" | "Mapa")?])[] = [
  ["Quantos títulos tem cada time?", "Quantos títulos cada time ganhou desde 2022?", "Gráfico"],
  ["Qual foi o jogo mais longo?", "Qual foi o jogo mais longo entre 2022 e 2026?", "Replay"],
  [
    "Os jogos estão mais curtos?",
    "Qual foi a duração média dos jogos, em minutos, em cada ano de 2022 a 2026?",
    "Gráfico",
  ],
  ["Onde o Robo mais morre?", "Onde o Robo mais morreu no mapa em 2024?", "Mapa"],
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
