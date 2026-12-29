/** One or two short plain sentences per answer. They name the covered tournaments: change them with
    the data. */
export interface FaqItem {
  question: string;
  answer: string;
}

/** Beside the question box: what helps someone about to ask. */
export const HOME_FAQ: readonly FaqItem[] = [
  {
    question: "O que dá para perguntar?",
    answer:
      "CBLOL de 2018 a 2026, LTA Sul 2025, Copa CBLOL 2026 e promoções. Vale jogador, time, campeão, draft, item, objetivo e o minuto a minuto.",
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

/** All of them, on /sobre. */
export const FULL_FAQ: readonly FaqItem[] = [
  ...HOME_FAQ,
  {
    question: "Tem gráficos e replays?",
    answer:
      "Comparações costumam vir com gráfico. Respostas sobre um jogo ou lance têm um botão para assistir ao replay.",
  },
  {
    question: "Por que aparece 2027?",
    answer: "É a promoção que vale vaga em 2027, jogada em 2026.",
  },
  {
    question: "De onde vêm os dados?",
    answer: "Do Leaguepedia, com as estatísticas oficiais da Riot.",
  },
  {
    question: "O que fica guardado?",
    answer: "O servidor registra sua pergunta e o IP cifrado. O histórico fica só neste navegador.",
  },
  {
    question: "Quem mais recebe meus dados?",
    answer:
      "A pergunta vai para um serviço de IA, então não escreva dados pessoais. A Cloudflare conta as visitas, sem cookies.",
  },
];
