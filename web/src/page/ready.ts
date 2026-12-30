// The examples' answers, made ahead by scripts/ready-answers.ts: they open at once and cost nothing.
import { parseAskResponse, type AskResponse } from "../answer";
import { locale } from "../i18n";
import { EXAMPLES } from "./examples";

export interface ReadyAnswer {
  response: AskResponse;
  /** When it was made, as the page shows it. */
  date: string;
}

/** The ready answer to an example; null for any other question, or if it does not load. */
export async function readyAnswer(question: string): Promise<ReadyAnswer | null> {
  if (!EXAMPLES[locale.value].some(([, example]) => example === question)) return null;
  const file = locale.value === "en" ? import("./ready.en.json") : import("./ready.json");
  const ready = await file.catch(() => null);
  const answers: Record<string, unknown> = ready?.default.answers ?? {};
  const response = parseAskResponse(answers[question]);
  return ready && response ? { response, date: ready.default.date } : null;
}
