// Asks the examples and writes their answers to src/page/ready.json (Portuguese) and ready.en.json,
// which the site shows without asking. Run it when an example changes or when new data changes an answer, and check each answer
// against the database before committing. Spends twelve questions of the API it asks:
//   node scripts/ready-answers.ts [http://localhost:8080]
import { writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { EXAMPLES } from "../src/page/examples.ts";

const api = process.argv[2] ?? "http://localhost:8080";
/** Asks, waiting as the API says when it is too soon for another question. */
async function ask(question: string, language: string): Promise<Response> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await fetch(`${api}/api/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, language }),
    });
    if (response.ok) return response;
    const wait = Number(response.headers.get("Retry-After"));
    if (response.status !== 429 || !(wait <= 60)) throw new Error(await response.text());
    await setTimeout((wait + 1) * 1000);
  }
  throw new Error(`No answer for "${question}"`);
}

const FILES = {
  "pt-BR": { name: "ready.json", date: {} },
  en: { name: "ready.en.json", date: { dateStyle: "long" } },
} as const;
for (const language of ["pt-BR", "en"] as const) {
  const answers: Record<string, unknown> = {};
  for (const [, question] of EXAMPLES[language]) {
    const response = await ask(question, language);
    // An example is shared by its own link: no token.
    const { share: _, ...answer } = (await response.json()) as Record<string, unknown>;
    answers[question] = answer;
    console.log(`${question}\n  ${String(answer.answer)}`);
  }
  const { name, date: style } = FILES[language];
  const date = new Date().toLocaleDateString(language, {
    ...style,
    timeZone: "America/Sao_Paulo",
  });
  const file = new URL(`../src/page/${name}`, import.meta.url);
  await writeFile(file, `${JSON.stringify({ date, answers }, null, 2)}\n`);
}
