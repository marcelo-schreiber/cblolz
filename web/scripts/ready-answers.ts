// Asks the examples and writes their answers to src/page/ready.json, which the site shows without
// asking. Run it when an example changes or when new data changes an answer, and check each answer
// against the database before committing. Spends six questions of the API it asks:
// ready.en.json is not written here: the API only answers in Portuguese, so change it by hand with
// the same data.
//   node scripts/ready-answers.ts [http://localhost:8080]
import { writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { EXAMPLES } from "../src/page/examples.ts";

const api = process.argv[2] ?? "http://localhost:8080";
/** Asks, waiting as the API says when it is too soon for another question. */
async function ask(question: string): Promise<Response> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await fetch(`${api}/api/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
    if (response.ok) return response;
    const wait = Number(response.headers.get("Retry-After"));
    if (response.status !== 429 || !(wait <= 60)) throw new Error(await response.text());
    await setTimeout((wait + 1) * 1000);
  }
  throw new Error(`No answer for "${question}"`);
}

const answers: Record<string, unknown> = {};
for (const [, question] of EXAMPLES["pt-BR"]) {
  const response = await ask(question);
  // An example is shared by its own link: no token.
  const { share: _, ...answer } = (await response.json()) as Record<string, unknown>;
  answers[question] = answer;
  console.log(`${question}\n  ${String(answer.answer)}`);
}
const date = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const file = new URL("../src/page/ready.json", import.meta.url);
await writeFile(file, `${JSON.stringify({ date, answers }, null, 2)}\n`);
