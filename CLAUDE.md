# CLAUDE.md — Gume

Gume (`gume.lol`; "cblolz" until 2027-01-01, still the name of the Worker, its D1 and the Releases' database up to `data-cblol-v6`) is a pocket CBLOL analyst: the user asks in Portuguese, an LLM writes SQL, the SQL runs on a read-only DuckDB, and `POST /api/ask` returns `{answer, items, assumptions, data, notes, chart, games, share}` (the SQL stays on the server); `GET /api/games/{id}/replay` replays a game.

Folders: `api/` backend (Java, Maven, Dockerfile, scripts, evals, data; Render, Root Directory `api`), `web/` front end (Vite + TypeScript; Netlify, `netlify.toml` at the root, base `web`), `feedback/` Cloudflare Worker + D1 (right/wrong on answers, and the answers people share). `docs/SECURITY.md` is the public security summary. **Backend commands and paths are relative to `api/`.** History and the reasons behind past changes are in `git log`.

## Status (2026-12-31)

Live and complete: data pipeline (Leaguepedia → raw JSON → DuckDB), sandboxed SQL, analyst loop, API, evals in CI, Docker on Render, feedback Worker, the HUD front end (Vue), charts and heat maps in answers and the game replay. Data: Release `data-cblol-v6` (CBLOL 2018–2024, LTA South 2025, CBLOL 2026, promotions for 2018–2020, 2026 and 2027). Evals: 70 items, `dev` 92%, `test` 91% (2026-12-31, one round). Next steps: **Roadmap**.

## Language (user decision)

- **English (US)** for everything that does not reach the user: code, comments, logs, tests, scripts, CI, docs, this file, red team agents, the eval dataset's fields/ids/notes, reports.
- **Portuguese (pt-BR)** for what the user sees or what talks to the LLM: the website, `answer`/`assumptions`/`message`, `SqlPrompt`, the schema COMMENTs, `analyst.QueryFeedback` (the query layer has no Portuguese) and the eval questions (3 are in English). Changing any of these changes accuracy: rerun the evals.
- **The site is also in English at `/en`** (user request, 2026-12-30: the CV link, for visitors who read no Portuguese). The page's words are in `web/src/locales/` (`web.md`), and the page sends its language with each question, which decides the answer's (`analyst.md`). The prompts and COMMENTs stay in Portuguese.
- **The MCP server speaks English** to the visitor's assistant (user decision, 2026-12-31; `mcp.md`).
- Database names and category values are English (`side` = 'blue', `role` = 'support', `league` = 'LTA South'); COMMENTs translate the question's terms.

## Stack (pinned versions)

- **Always the latest LTS** of Java and Node (user request), pinned in `{api,web,feedback}/.tool-versions`.
- Java 25 (Temurin; `--release 25` and enforcer; images pinned by digest), Maven Wrapper → Maven 3.10.3 (SHA-256 pinned). Spring Boot 4.2.1, duckdb_jdbc 2.0.1.0.
- Pins for Trivy findings: `libc6 libc-bin locales login passwd` in the final image's `apt-get install`; none above Spring Boot's BOM and no exception in `api/.trivyignore` since Boot 4.
- **Jackson 2** in the app and its HTTP API (`spring-boot-jackson2`, `spring.http.converters.preferred-json-mapper`), though Boot 4 defaults to 3: moving is a rename over ~50 files. Boot has deprecated that module. On a Boot major, check every key of `application*.yml` against its metadata: a renamed one is ignored in silence (`server.error.*` became `spring.web.error.*`).
- **No Spring AI** (2026-12-23): 1.1 crashes on Boot 4 (`NoSuchMethodError` on every call), and 2.x brings OpenAI's Java SDK (image +78 MB, app memory +50 MB, first question 9 s: refused by the user). `OpenAiLlmClient` makes the one call the app needs over Spring's RestClient.
- Node 26, pnpm 12 (`packageManager`, `PNPM_VERSION` in `netlify.toml`; pnpm only). Vite 8, TypeScript 7 strict, Vitest 5 + happy-dom, Prettier, self-hosted fonts. Libraries and frameworks over hand-rolled code (user decision, repeated 2026-12-23: don't reinvent the wheel): Vue 3 for the page and the replay (user decision, 2026-12-23, after trying it next to Svelte), VueUse for timers and browser events, vue-i18n for the two languages (2026-12-30), Chart.js for the answer's chart (2026-12-23, in place of our own over uPlot and Lit), uPlot only for the replay's gold chart, PixiJS for the replay map. Valibot checks what the API sends (`answer.ts`, `replay/parse.ts`, the Worker's `payload.ts`): the schema is also the type, so never write the type and the check apart. `vue-tsc` needs TypeScript's JavaScript compiler, which 7 no longer has: `scripts/vue-check.cjs` runs it with TypeScript 6 (`typescript6`; remove once `vue-tsc` works with 7).
- `feedback/`: wrangler 4, Valibot as its only runtime dependency, `ws` overridden in `pnpm-workspace.yaml` for a GHSA (remove once miniflare depends on ≥ 8.23.2).
- Deploy: Render free (512 MB, 0.1 CPU): the app must stay light.

## Local environment (user decision)

CachyOS (Arch) with **mise**, which reads `.tool-versions` (keep them; no `mise.toml`). pnpm: `mise use -g pnpm@<packageManager version>` (Node 26 has no Corepack). Never suggest `apt` or `brew` for this machine (`pacman`); `apt-get` is right inside the Dockerfile and CI.

## Commands

Backend (in `api/`):

- `./mvnw verify`: every gate (what CI runs). `./mvnw spotless:apply`: format.
- `./mvnw spring-boot:run -Dspring-boot.run.profiles=ingest`: raw data of the pages in `application-ingest.yml` into `raw/cblol/` (~40 min first time, cached after). Quick check of new pages: `-Dspring-boot.run.arguments="--ingest.sample-games-per-tab=1 --ingest.output-dir=raw/sample"`, then transform with `--transform.raw-dir=raw/sample --transform.output=data/sample.duckdb`.
- `... profiles=transform`: builds `data/gume.duckdb` from `raw/` and the replays next to it, `data/replays/` (deterministic content, ~40 s, 74 + 24 MB, runs in `-Xmx600m`). Stops if Leaguepedia and Riot disagree.
- `... profiles=ask -Dspring-boot.run.arguments="--question='...' --llm.model=X"`: one question with the real LLM (spends credit).
- `... profiles=eval -Dspring-boot.run.arguments="--eval.min-accuracy=0.825"`: evals with the real LLM (spends credit, capped by `--eval.budget-usd`), report in `evals/report/`. Filters `--eval.subsets|categories|ids`; `--eval.write-answers=false` as in CI; `--eval.min-accuracy`.
- `scripts/package-data.sh` (pack for a Release), `scripts/fetch-data.sh [tag]` (download it, by default the Dockerfile's; `GH_TOKEN` uses `gh`; without the replays, which the transform writes). `scripts/refresh-data.sh [--force]` (next Release from the latest one plus the new games, into `build/refresh/out`; needs the jar) and `scripts/publish-data.sh` (creates the Release and its PR): what the `Data refresh` workflow runs.
- `docker build -t gume:dev --build-context release=dist .`; `scripts/docker-check.sh gume:dev` (~74 checks under Render's restrictions from `scripts/render-like.sh`, the one place to change if Render changes; `CHECK_CPUS=0.1`); `scripts/red-team-run.sh <attacks.sql>` (`RED_TEAM_IMAGE=gume:dev` runs inside the image); `scripts/fake-llm.py [port]` (returns the question as SQL: a perfect injection, free; point the app with `LLM_BASE_URL`, `LLM_API_KEY=x`).
- `scripts/mcp-eval.py [--guide file]`: the MCP server's questions (`evals/mcp.toml`) through Codex, on the ChatGPT subscription; needs a local server (see its header).
- Live tests, off by default: `./mvnw verify -Dllm.live=true -Dit.test=AnalystLiveIT -Dtest=NoUnitTests -Dsurefire.failIfNoSpecifiedTests=false -Djacoco.skip=true` (same with `leaguepedia.live` and the Leaguepedia ITs).

Front end (in `web/`): `pnpm dev` (`localhost:5173`, proxies `/api` to :8080, `/feedback` and `/share` to :8787, stripping `Origin`; `GUME_DEV_API`/`GUME_DEV_FEEDBACK`), `pnpm run verify`, `pnpm run format`.

Feedback (in `feedback/`): `pnpm dev` (local D1; to share answers locally, run the API with `SHARE_KEY=local-share-key-with-32-characters`), `pnpm run verify`, `pnpm run deploy` (migrations + deploy; `pnpm wrangler login` once), `pnpm run export` (last 200 rows).

## Conventions

- Commits: English, Conventional Commits, ending with Claude's `Co-Authored-By` line. One step at a time, each ending with `verify` passing and a commit. Ask when in doubt; check before installing or changing the plan; record decisions here.
- Tests: `*Test` unit (Surefire), `*IT` integration (Failsafe). No test touches the network.
- **Secrets** only in the environment or `api/.env` (git-ignored). **Claude never reads or prints `.env`**, only runs the app with it. Secret-holding classes mask `toString()`.
- **Front end**: everything from the API was written by an LLM and goes in as text only, never `innerHTML` or `v-html`. More in `.claude/rules/web.md`.
- Base package `lol.gume`.
- **README**: written for who opens the repository for the first time; its GIF (`docs/demo.gif`) is the live site, with the waits for the LLM cut. Record it again when the look changes, and update the accuracy with the evals.

## Quality gates

- `./mvnw verify`: Spotless, `-Xlint:all -Werror`, tests, line coverage ≥ `coverage.minLines` (0.70), enforcer, COMMENT on every table/view/column.
- `pnpm run verify`: Prettier, strict `tsc`, `vue-tsc`, Vitest, build (+ wrangler dry-run in `feedback/`).
- CI: gitleaks over history; Trivy on the image and both lockfiles (binary pinned by SHA-256; fixable HIGH/CRITICAL fail; exceptions in `api/.trivyignore`); Docker image + `docker-check.sh`; weekly Dependabot; eval accuracy (workflow `Evals`). Actions are pinned by commit SHA, with the version in a comment, and the jobs that hold a secret (`evals.yml`, `data-refresh.yml`) use no Maven cache (SC-006).
- GitHub settings (user decision, 2026-12-27): `main` only takes pull requests with the five CI jobs green (ruleset `main-needs-pr-and-ci`, which names the jobs: **renaming a job in `ci.yml` means changing it too**), CI on a pull request from outside always waits for approval, and new Releases are immutable (a wrong one is replaced by the next version, never edited).

## Where the rest is

The details of each area are in `.claude/rules/`. Claude Code loads a file when it reads a file of that area. **Changing code only through the shell, or planning a change, read the file of the area first.** Record decisions there, or here when they cross areas; keep this file under 200 lines.

- `data.md`: Data, Leaguepedia facts, Data pipeline.
- `query.md`: SQL security.
- `analyst.md`: Analyst, LLM provider.
- `evals.md`: Evals.
- `api.md`: API.
- `mcp.md`: MCP server.
- `web.md`: Front end.
- `feedback.md`: Feedback.
- `deploy.md`: Deploy.

## Decisions

- Embedded DuckDB, not Postgres. The raw JSON (`raw/`, gzip) is the source of truth; `gume.duckdb` is derived, keeps COMMENTs and ships inside the image (no download on cold start, `enable_external_access=false`). No Parquet.
- Full schema in the prompt; table selection only if evals show a gain.
- DuckDB loads only in the worker process: only an OS limit protects the server.
- **Thinking always off** (user decision), in app, `ask` and evals.
- Beans by condition, never `@Profile` lists: `@AnswersQuestions` (executor, analyst; off with `gume.answers-questions: false`), `@ServesApi` (controllers, filters). A new command only needs its `application-<name>.yml`.
- `query.max-rows` (50) is what the API returns, what the writer sees and the most list items.

## Red team (agents in `~/.claude/agents/red-team-*.md`, outside git)

`whitebox` (`rt-`), `blackbox` (`bb-`, HTTP only), `prompt` (`pi-`, abuse of the LLM; real LLM only `qwen3-7-flash`, ≤ US$ 0.025 per session), `supply` (`sc-`, poisoned Leaguepedia data, the refresh, CI and dependencies), `web` (`wb-`, the site in a headless Firefox and the feedback Worker). Each session ≤ 150 attacks; only the local environment, never the live site, with a canary key. **The LLM is not a defense**: assume all its output is the attacker's. Reports in `security/` (git-ignored); fixes become regression tests.
**The repository is public**: what is open, how to reproduce it and what gets around a defense go only in `api/security/` (`open-findings.md` first; it exists only in the main checkout, not in worktrees), never in this file, a commit or a PR. `docs/SECURITY.md` has the general risks. Fixed findings may be named here and in the code.

## Roadmap

**Done**: 0–13 (pipeline, safe SQL, analyst, API, evals, Docker, Render, front end, feedback); 14.1 survey of older years; 14.2 untied from 2025; 14.3 2022–2024, 2026 and promotions; 14.4 titles, awards, tenures; 14.6 first batch (sales, level-ups, positions, spell casts, `team_frames`, `kill_participants`); VOD links (`data-cblol-v4`); 15 HUD redesign; 16.1 charts in answers; 16.2–16.4 replay (gold timeline with markers, minimap, kill feed, YouTube link); draft and item purchases in the replay (2026-12-30); heat maps in answers (2026-12-30).

**Next**:

- **17** English for visitors from abroad: 17.1 the page and the replay at `/en` (done 2026-12-30); 17.2 answers in English (done 2026-12-30); 17.3 `/about`, the English `/sobre`, with one question followed from the SQL to the answer (done 2026-12-30).
- **18** Follow-up questions and shared threads (approved 2026-12-31, one PR each): 18.1 the API and its evals (done 2026-12-31); 18.2 the page: a conversation is one continuous page with the box for the next question at its foot, "Entendi como: …" (done 2026-12-31); 18.3 sharing a thread as not shared (default), link only or public, changed or removed from the same browser, with every answer signed by the API and existing links kept link-only (the API and the Worker done 2026-12-31; the page comes after the Worker is deployed); 18.4 `/comunidade` and `/community`, where a public thread shows **only after the user approves it** (user decision), pinned first, no comments, votes or names; 18.5 red team on the prompt and the site before the 2027 Cup.
- **19** MCP server, for Claude and ChatGPT (approved 2026-12-31, one PR each, `mcp.md`): 19.1 the server, off by default (done 2027-01-01); 19.2 its limits and usage counts (done 2027-01-01); 19.3 image checks, measures at 0.1 CPU and red team (done and live 2027-01-01, tested with Claude on the web); 19.4 accuracy with and without the guide, with questions the web does not answer (done 2027-01-01, 53 of 60 with the tuned guide, `mcp.md`); 19.5 install page and privacy policy, in both languages (done 2027-01-01); 19.6 the catalogs: an "Add to Claude" button and the official MCP Registry (2027-01-02, `mcp.md`), then Claude's directory once Riot has answered about the project's registration, and not ChatGPT's for now; **after v1** (user decisions): charts in the chat (MCP Apps) and login with OAuth, for a fair limit per person on Claude and a real count of users (`mcp.md` has when it is worth it).
- **20** Rename to **Gume** at `gume.lol` (user decision, 2027-01-01: no Riot trademark in the name; "CBLOL" stays where it says what the site is about), one PR each: 20.1 the API and the Worker accept `https://gume.lol` too (done 2027-01-01); 20.2 name, addresses, pictures and MCP, with the API at `api.gume.lol` (done 2027-01-01; the GIF is 20.6); 20.3 the prompts, which lose the name instead of saying "Gume" (also an item, Gume do Infinito), with the evals (done 2027-01-01, 66 of 70, no change); 20.4 the GitHub repository, `marcelo-schreiber/gume.lol`, then `DATA_URL` and links (done 2027-01-01; GitHub redirects the old name until another repository takes it, so never create a `cblolz`); 20.5 package `lol.gume`, `gume.duckdb` (`fetch-data.sh` must still take the v6 Release's `cblolz.duckdb.zst`), image and scripts (done 2027-01-01); 20.6 the README's GIF, and the old site out of the CORS lists (done 2027-01-01). Render's `onrender.com` address is off. The Netlify site keeps its name for now (user decision: links to `cblolz.netlify.app` are already out); renaming it ends the redirect, then its rule in `netlify.toml` goes and the `www` record at Porkbun changes. Keep `SHARE_KEY`, the Worker and its D1.
- **14.8** CBLOL 2027 Cup: the `Data refresh` workflow brings each round from 2027-01-25; the first PR needs the SEO/FAQ copy (the FAQ item on 2027 being only the promotion is gone since 2026-12-31, user request).
- **14.5** 2016–2017 (partial Riot JSON; 2018–2021 done on 2026-12-23): masteries instead of runes, bo2 draws, tiebreaker and relegation tabs.
- **14.7** Evals for every period: 2018–2021, renames and Cup vs split done on 2026-12-27; bo2 draws come with 14.5.
- **Security**: nothing planned; what is open is in `api/security/open-findings.md` (local).
- **14.6** more Riot fields (not chosen yet): `challenges` subset, skill order, surrenders, special kills.
- **16** later: player radar (next), grouped/stacked bars.
- Later: Brazilians at Worlds/MSI; Turnstile on feedback; paid Render plan once the site is in use. Not now: games without Riot JSON.
