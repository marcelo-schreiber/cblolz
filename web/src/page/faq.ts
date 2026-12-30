import type { Locale } from "../i18n";

/** One or two short plain sentences per answer. They name the covered tournaments: change them with
    the data. */
export interface FaqItem {
  question: string;
  answer: string;
}

/** Beside the question box: what helps someone about to ask. */
const PORTUGUESE: readonly FaqItem[] = [
  {
    question: "O que dá para perguntar?",
    answer:
      "CBLOL de 2018 a 2024 e de 2026, LTA Sul 2025, Copa CBLOL 2026 e promoções. Vale jogador, time, campeão, draft, item, objetivo e o minuto a minuto.",
  },
  {
    question: "A resposta pode estar errada?",
    answer: "Pode. Uma IA monta a consulta, então confira a tabela e as suposições.",
  },
  {
    question: "Por que demorou?",
    answer: "O servidor é gratuito e às vezes leva uns 40 segundos para acordar.",
  },
  {
    question: "Tem limite de perguntas?",
    answer: "5 por minuto e 30 por hora.",
  },
];

/** What is kept is here too: there is no /sobre in English yet. */
const ENGLISH: readonly FaqItem[] = [
  {
    question: "What can I ask?",
    answer:
      "Anything about players, teams, champions, drafts, items, objectives and what happened minute by minute. It covers CBLOL from 2018 to 2024 and 2026, LTA South 2025 (CBLOL's name that year), the 2026 CBLOL Cup and the promotion series.",
  },
  {
    question: "How does it work?",
    answer:
      "An AI turns the question into SQL, the site checks that it only reads data and runs it, and the AI writes the answer from the rows.",
  },
  {
    question: "Can the answer be wrong?",
    answer: "Yes. An AI writes the query, so check the table and the assumptions.",
  },
  {
    question: "What do you keep?",
    answer:
      "The server logs your question and a code in place of your IP. Votes, comments and shared answers are stored. The question goes to an AI service, so leave personal data out. Cloudflare counts visits, without cookies.",
  },
  {
    question: "Are there limits?",
    answer:
      "5 questions a minute and 30 an hour. The server is free and sometimes takes about 40 seconds to wake up.",
  },
];

export const HOME_FAQ: Record<Locale, readonly FaqItem[]> = { "pt-BR": PORTUGUESE, en: ENGLISH };

/** On /sobre: what only matters there, privacy first (the home links to it), then the same ones. What
    its sections already say (what to ask, charts and replays, where the data comes from) is not asked
    again. */
export const ABOUT_FAQ: readonly FaqItem[] = [
  {
    question: "O que fica guardado?",
    answer:
      "O servidor registra sua pergunta e um código no lugar do seu IP. Se você disser se a resposta está certa, guardamos também a resposta e o seu comentário. Uma resposta compartilhada fica guardada para quem tem o link. O histórico fica só neste navegador.",
  },
  {
    question: "Quem mais recebe meus dados?",
    answer:
      "A pergunta vai para um serviço de IA, então não escreva dados pessoais. A Cloudflare conta as visitas, sem cookies.",
  },
  {
    question: "Por que aparece 2027?",
    answer: "É a promoção que vale vaga em 2027, jogada em 2026.",
  },
  ...PORTUGUESE.slice(1),
];
