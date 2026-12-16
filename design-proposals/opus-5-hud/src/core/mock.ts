// A fake API with the real site's states, so loading/error/rate-limit screens can be shown by URL:
// ?state=loading | rate | asleep | unavailable | error | empty   and   ?status=<pill>.
import { answerById, answers } from './fixtures';
import type { AnswerFixture } from './types';

export type ServerStatus = 'checking' | 'ready' | 'waking' | 'offline' | 'unavailable';

export const statusLabel: Record<ServerStatus, string> = {
  checking: 'Conectando',
  ready: 'Pronto',
  waking: 'Acordando',
  offline: 'Sem conexão',
  unavailable: 'Indisponível',
};

export type DemoState = 'loading' | 'rate' | 'asleep' | 'unavailable' | 'error' | 'empty';

export const demoStates: { id: DemoState; label: string }[] = [
  { id: 'loading', label: 'Carregando (~10 s)' },
  { id: 'asleep', label: 'Servidor dormindo' },
  { id: 'rate', label: 'Limite de perguntas' },
  { id: 'unavailable', label: 'Indisponível' },
  { id: 'error', label: 'Sem SQL válido' },
  { id: 'empty', label: 'Sem dados' },
];

export interface ApiError {
  error: string;
  message: string;
  retryAfter?: number;
}

export const errors: Record<'rate' | 'unavailable' | 'error', ApiError> = {
  rate: {
    error: 'RATE_LIMITED',
    message: 'Muitas perguntas seguidas. Tente de novo em instantes.',
    retryAfter: 42,
  },
  unavailable: {
    error: 'UNAVAILABLE',
    message: 'O servidor está indisponível agora. Tente mais tarde.',
  },
  error: {
    error: 'NO_VALID_SQL',
    message: 'Não consegui transformar a pergunta numa consulta. Tente com outras palavras.',
  },
};

export const emptyAnswer: AnswerFixture = {
  id: 'empty',
  question: 'Quantos pentakills houve na Copa CBLOL 2026?',
  chartHint: null,
  response: {
    answer: 'Não houve nenhum pentakill na Copa CBLOL 2026.',
    items: [],
    assumptions: [],
    data: { columns: ['jogador', 'pentakills'], rows: [] },
    notes: [],
  },
};

export function params(): URLSearchParams {
  return new URLSearchParams(location.search);
}

export function initialStatus(): ServerStatus {
  const s = params().get('status');
  const ok: ServerStatus[] = ['checking', 'ready', 'waking', 'offline', 'unavailable'];
  return ok.includes(s as ServerStatus) ? (s as ServerStatus) : 'ready';
}

export function initialDemoState(): DemoState | null {
  const s = params().get('state');
  return demoStates.some((d) => d.id === s) ? (s as DemoState) : null;
}

export type AskOutcome =
  | { kind: 'answer'; fixture: AnswerFixture }
  | { kind: 'error'; error: ApiError };

/** Matches a typed question to a fixture (exact or by keyword); unknown questions get the text answer. */
export function fixtureFor(question: string): AnswerFixture {
  const q = question.trim().toLowerCase();
  const exact = answers.find((a) => a.question.toLowerCase() === q);
  if (exact) return exact;
  const keys: [RegExp, string][] = [
    [/drag/, 'pie'],
    [/mapa|onde|primeiro abate|first blood/, 'map'],
    [/ouro.*dano|dano.*ouro/, 'scatter'],
    [/minuto|evolu/, 'line'],
    [/matou|abates|kills/, 'bar'],
  ];
  for (const [re, id] of keys) if (re.test(q)) return answerById(id)!;
  return answerById('text')!;
}

/** Simulated call: `delayMs` stands for the ~10 s an LLM round trip takes. */
export function ask(
  question: string,
  state: DemoState | null,
  delayMs: number,
  signal?: AbortSignal,
): Promise<AskOutcome> {
  return new Promise((resolve, reject) => {
    const wait = state === 'loading' ? 1e9 : state === 'asleep' ? delayMs * 3 : delayMs;
    const timer = setTimeout(() => {
      if (state === 'rate' || state === 'unavailable' || state === 'error') {
        resolve({ kind: 'error', error: errors[state] });
      } else if (state === 'empty') {
        resolve({ kind: 'answer', fixture: emptyAnswer });
      } else {
        resolve({ kind: 'answer', fixture: fixtureFor(question) });
      }
    }, wait);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('aborted', 'AbortError'));
    });
  });
}

/** Example questions on the home screen: each one opens a fixture (one per chart type). */
export const examples: { id: string; short: string }[] = [
  { id: 'bar', short: 'Quem mais matou em 2026' },
  { id: 'map', short: 'Onde saíram os primeiros abates' },
  { id: 'line', short: 'Ouro de quem vence, minuto a minuto' },
  { id: 'pie', short: 'Dragões mais comuns em 2026' },
];

export const faq: { q: string; a: string }[] = [
  {
    q: 'O que dá para perguntar?',
    a: 'Sobre o CBLOL de 2022 a 2026: splits, playoffs, a LTA Sul 2025, a Copa 2026 e as promoções. Jogadores, times, campeões, draft, objetivos e eventos minuto a minuto.',
  },
  {
    q: 'A resposta pode estar errada?',
    a: 'Pode. Uma IA transforma a pergunta numa consulta. Confira a tabela e as suposições.',
  },
  {
    q: 'Por que demorou?',
    a: 'O servidor é gratuito e dorme quando ninguém usa. Acordar leva cerca de 40 segundos.',
  },
  { q: 'Tem limite de perguntas?', a: '5 por minuto e 30 por hora, para cada pessoa.' },
];

export const riotNotice =
  "cblolz isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.";

export const placeholder = 'Quem mais morreu antes dos 10 minutos em 2024?';

/** For states opened by URL (?state=rate...), the final screen without waiting, so it can be linked. */
export function immediateOutcome(state: DemoState | null, question: string): AskOutcome | null {
  if (state === 'rate' || state === 'unavailable' || state === 'error') return { kind: 'error', error: errors[state] };
  if (state === 'empty') return { kind: 'answer', fixture: emptyAnswer };
  void question;
  return null;
}
