import type { Locale } from "../i18n";

/**
 * The questions to start from: the label, the question and what its answer opens (said only when it
 * always does: each was asked several times with the real LLM; one with a single number has nothing
 * to say). Each one in Portuguese is a question of the evals (api/evals/dataset.yaml), and its answer
 * is ready in ready.json: a change here means running scripts/ready-answers.ts again. The English ones
 * are the same questions (two are in the evals in English too), in the order that asks the least about
 * CBLOL first; ready.en.json has their answers.
 */
type Example = readonly [string, string, ("chart" | "replay" | "map")?];
export const EXAMPLES: Record<Locale, readonly Example[]> = {
  "pt-BR": [
    ["Quantos títulos tem cada time?", "Quantos títulos cada time ganhou desde 2022?", "chart"],
    ["Qual foi o jogo mais longo?", "Qual foi o jogo mais longo entre 2022 e 2026?", "replay"],
    [
      "Os jogos estão mais curtos?",
      "Qual foi a duração média dos jogos, em minutos, em cada ano de 2022 a 2026?",
      "chart",
    ],
    ["Onde o Robo mais morre?", "Onde o Robo mais morreu no mapa em 2024?", "map"],
    [
      "Quem fecha o Gume do Infinito mais rápido?",
      "Quem comprou o Gume do Infinito mais rápido em 2024?",
      "replay",
    ],
    [
      "5 mil de ouro aos 15 garante a vitória?",
      "Qual a taxa de vitória, em porcentagem, de quem tinha 5 mil de ouro de vantagem aos 15 minutos em 2026?",
    ],
  ],
  en: [
    [
      "Are games getting shorter?",
      "What was the average game length, in minutes, in each year from 2022 to 2026?",
      "chart",
    ],
    [
      "Does a 5k gold lead at 15 win the game?",
      "What was the win rate, in percent, of teams with a 5k gold lead at 15 minutes in 2026?",
    ],
    ["What was the longest game?", "What was the longest game between 2022 and 2026?", "replay"],
    ["Which team has the most titles?", "How many titles has each team won since 2022?", "chart"],
    [
      "Who rushed Infinity Edge the fastest?",
      "Who bought Infinity Edge the fastest in 2024?",
      "replay",
    ],
    [
      "Where on the map does Robo die the most?",
      "Where on the map did Robo die the most in 2024?",
      "map",
    ],
  ],
};
