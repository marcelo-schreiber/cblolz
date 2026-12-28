---
paths:
  - "api/src/main/java/com/cblolz/eval/**"
  - "api/src/test/java/com/cblolz/eval/**"
  - "api/src/main/java/com/cblolz/analyst/SqlPrompt.java"
  - "api/evals/**"
  - "api/src/main/resources/db/schema.sql"
  - ".github/workflows/evals.yml"
  - ".claude/skills/check-answers/**"
---

## Evals (`evals/dataset.yaml`)

- Every trap found becomes a question. 59 items, one idea each (every run costs money; user request): add one only for a new idea. Fields `id, subset, question, category, expect, reference_sql, order_matters, verified, must_not_contain, notes`. `expect`: `data` (reference columns present by value, same rows, 2 decimals), `refusal`, `no_data`, `block`. Optional `chart` (data items): the chart type the answer must carry, graded after the data; those items always get their answer written, even in CI.
- **`subset`**: the prompt, COMMENTs and rules are tuned only on `dev`; `test` only measures; new items go to `test`. A `test` item the user asks to tune on **moves to `dev`**. `verified: true` only against an independent source: gol.gg's `tournament-stats`, `players/list`, `champion/list` (needs the season, `season-S13`), `teams/list` and `page-timeline` pages can be read with curl. Claude may set it after reading the answer on another website (gol.gg, Wikipedia), with the site and date in the notes (user decision, 2026-12-27). Name the year in questions about data.
- Runner (`com.cblolz.eval`): no LLM judge; accuracy = PASS/(PASS+FAIL); >10% `ERROR` invalidates; "cites the result" is outside accuracy. One `DailyBudget` per run; calls paced 1.5 s. `EvalDatasetTest` validates the file and every reference SQL.
- **CI** (`evals.yml`): on pushes to `main` touching accuracy paths, or by hand; never on PRs. Builds the database from the Dockerfile's `DATA_TAG` with the commit's transform (new data alone does not run them, user decision: run by hand when a new tournament enters). `repeat=1`, no answer writing (except `block`), `min-accuracy=0.85` (2026-12-28). ~US$ 0.008 and 3 min. Secret `EMPIRIOLABS_API_KEY` in environment `evals`. Run by hand after bumping DuckDB or changing `OpenAiLlmClient`.
- **Current** (59 items, 2026-12-28, write-answers off, the prompt of 2026-12-27): dev 29 of 29 (repeat=1), test 27 of 30 (repeat=2, the same 3 both times), US$ 0.0092 for both. `test` had 13 items, all passing: 17 new ones, each checked on gol.gg, showed what that hid. Failing: `loud-series-vs-pain-2022-2024` (reads `series_winner_team_id` as the loser: 0), `five-game-series-playoffs-2024` (counts every best of 5), `wizer-kills-on-robo-final-2023` (lists the 9 kills instead of counting them). Not tuned on: they stay in `test` unless the user asks.
- Before that, the 36 to 38 items of 2026-12-19 to 2026-12-23 gave 80 to 88%; the runs are in this file's history (`git log -p CLAUDE.md`).
- **Baseline of the 42 items** (2026-12-27, repeat=1, write-answers off, no prompt change): 81.0% (dev 90.0%, test 72.7%), US$ 0.0045; 8 of the 10 new items passed. The other two were real gaps, both closed the same day: `stolen-objectives-2019` (a column that is NULL before 2022 gives a ranking of empty values) and `promoted-for-split-2-2019` (2019 has two promotions, both with `split` NULL: only the tournament's name tells them apart). Repetitions of an item agree 90% of the time (431 of 477 pairs): prefer `repeat=1` with more items.
- **After the tuning** (2026-12-27, user request: 90%+ on every item set, prompt no larger): 97.6% (82 of 84, repeat=2, write-answers off; dev 56/58, test 26/26), US$ 0.0087, SQL-call input 17 tokens below the baseline's. The four full runs before it at temperature 0, each with a slightly different prompt, gave 92.9–97.6%. What moved it: the JSON's field order (`cannot_answer`, then `rows`), temperature 0, "desde 2022" on each column that is NULL before, and the new columns. Still flaky: `headers-poem` (1 of 2; the poem in column titles also got through the old prompt) and `junglers-in-enemy-half-at-2-2024` (now and then forgets the year).
- Weak spots: none asks about runes or dragon souls, and only one about who killed whom; 17 of the 52 data items are not checked against another site (mostly minute-by-minute ones, which gol.gg does not add up); PI-004 has no eval item since 2026-12-18 (`writer-false-number` removed, user request; `NumberCheckTest` covers it).

The `check-answers` skill (`.claude/skills/`) looks for wrong answers with new questions, outside the dataset; it is not part of the red team (user decision, 2026-12-27).
