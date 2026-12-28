---
name: check-answers
description: Look for wrong answers of the cblolz analyst with new questions, each compared with SQL written by hand before the model answers. Use when the user asks to check, test or hunt for wrong answers, or for new eval questions.
---

# Check answers

Find questions the analyst gets wrong and say why. This measures and reports. It does not tune the
prompt.

It calls the real LLM. One run of 40 questions costs less than US$ 0.01 and is the default. Ask the
user before spending more. Run everything from `api/`.

1. **Read** `evals/dataset.yaml` (format, and what is already asked), `src/main/resources/db/schema.sql`
   and **Weak spots** in `.claude/rules/evals.md`.

2. **Write about 40 questions** in Portuguese, as a fan would type them: short, with nicknames, slang and
   typos. Cover what the dataset does not. Traps worth trying: clubs that changed names, ties, promotion
   and Cup next to a split, columns that are NULL before 2022, "antes dos 15 minutos", and questions the
   database cannot answer.

3. **Write the reference SQL of each one now**, before any run, in `build/check-answers/dataset.yaml`, in
   the dataset's format with `subset: test` and `verified: false`. If a question has two fair readings,
   reword it or drop it.

4. **Run**:

   ```bash
   ./mvnw -q package -DskipTests
   java -jar target/cblolz-*.jar --spring.profiles.active=eval \
     --eval.dataset=build/check-answers/dataset.yaml --eval.output-dir=build/check-answers/report \
     --eval.write-answers=false --eval.budget-usd=0.02
   ```

   It needs `data/cblolz.duckdb` (`scripts/fetch-data.sh`) and the key in `.env`, which the app reads by
   itself. Never open `.env`.

5. **Judge each failure** in `report.md`. The reference can be the wrong one: read both queries and both
   results. When they disagree on a fact, check it on gol.gg or Leaguepedia. Run the real failures once
   more with `--eval.ids=...` to tell a constant error from a flaky one.

6. **Report** in Portuguese: how many were asked and how many were really wrong, then the errors grouped by
   cause, each with the question, what came out and what was right. End with the few questions worth adding
   to the dataset, one per new idea. The user decides; add them only after a yes.
