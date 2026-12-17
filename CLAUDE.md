# CLAUDE.md — cblolz

cblolz is a pocket CBLOL analyst: the user asks in Portuguese, an LLM writes SQL, the SQL runs on a read-only DuckDB, and `POST /api/ask` returns `{answer, items, assumptions, data, notes, chart, games}` (the SQL stays on the server); `GET /api/games/{id}/replay` replays a game an answer names.

Folders: `api/` backend (Java, Maven, Dockerfile, scripts, evals, data; Render, Root Directory `api`), `web/` front end (Vite + TypeScript; Netlify, `netlify.toml` at the root, base `web`), `feedback/` Cloudflare Worker + D1 (right/wrong on answers). `docs/SECURITY.md` is the public security summary. **Backend commands and paths are relative to `api/`.**

## Language (user decision)

- **English (US)** for everything that does not reach the user: code, comments, logs, tests, scripts, CI, docs, this file, red team agents, the eval dataset's fields/ids/notes, reports.
- **Portuguese (pt-BR)** for what the user sees or what talks to the LLM: the website, `answer`/`assumptions`/`message`, `SqlPrompt`, the schema COMMENTs (the schema half of the prompt), `analyst.QueryFeedback` (the query layer has no Portuguese) and the eval questions. Changing any of these changes accuracy: rerun the evals.
- Database names and category values are English (`side` = 'blue', `role` = 'support', `league` = 'LTA South'); COMMENTs translate the question's terms.

## Stack (pinned versions)

- **Always the latest LTS** of Java and Node (user request), pinned in `api/.tool-versions`, `web/.tool-versions`, `feedback/.tool-versions`;
- Java 25 (Temurin; `--release 25` and enforcer in the pom; CI; `Dockerfile` images pinned by digest), Maven Wrapper → Maven 3.10.2 (SHA-256 pinned). Spring Boot 3.5.16, Spring AI 1.1.8 (only `spring-ai-openai`, no starter), duckdb_jdbc 2.0.1.0.
- Pins above the BOM for Trivy findings: `tomcat.version`, `jackson-bom.version` (remove once Spring Boot's catches up), `libc6 libc-bin locales login passwd` in the final image's `apt-get install`. Spring Framework 6.2's three findings are fixed only in 7.x, do not apply and are in `api/.trivyignore` with the reason.
- Node 26, pnpm 12 (`packageManager`, `PNPM_VERSION` in `netlify.toml`; pnpm only). Vite 8, TypeScript 7 strict, Vitest 5 + happy-dom, Prettier, self-hosted fonts. No app framework; libraries over hand-rolled code (user decision, 2026-12-17): Lit (lit-html templates for the views), and for charts and the replay uPlot and PixiJS.
- `feedback/`: wrangler 4, no runtime dependencies, `ws` overridden in `pnpm-workspace.yaml` for a GHSA (remove once miniflare depends on ≥ 8.23.0).
- Deploy: Render free (512 MB, 0.1 CPU): the app must stay light.

## Local environment (user decision)

CachyOS (Arch) with **mise**, which reads `.tool-versions` (keep them; no `mise.toml`). pnpm: `mise use -g pnpm@<packageManager version>` (Node 26 has no Corepack). Never suggest `apt` or `brew` for this machine (`pacman`); `apt-get` is right inside the Dockerfile and CI.

## Commands

Backend (in `api/`):

- `./mvnw verify`: every gate (what CI runs). `./mvnw spotless:apply`: format.
- `./mvnw spring-boot:run -Dspring-boot.run.profiles=ingest`: raw data of the pages in `application-ingest.yml` into `raw/cblol/` (~40 min first time, cached after). Quick check of new pages: `-Dspring-boot.run.arguments="--ingest.sample-games-per-tab=1 --ingest.output-dir=raw/sample"`, then transform with `--transform.raw-dir=raw/sample --transform.output=data/sample.duckdb`.
- `... profiles=transform`: builds `data/cblolz.duckdb` from `raw/`, deterministically in content (~20 s, 50 MB for 1,269 games, ~1.1 GB RSS with the default heap, runs in `-Xmx600m`). Stops if Leaguepedia and Riot disagree.
- `... profiles=ask -Dspring-boot.run.arguments="--question='...' --llm.model=X"`: one question with the real LLM (spends credit).
- `... profiles=eval -Dspring-boot.run.arguments="--eval.models=a,b --eval.repeat=2"`: evals with the real LLM (spends credit, capped by `--eval.budget-usd`), report in `evals/report/`. Filters `--eval.subsets|categories|ids`; `--eval.write-answers=false` as in CI; `--eval.min-accuracy`.
- `scripts/package-data.sh` (pack for a Release), `scripts/fetch-data.sh <tag>` (download it; `GH_TOKEN` uses `gh`).
- `docker build -t cblolz:dev --build-context release=dist .`; `scripts/docker-check.sh cblolz:dev` (~74 checks, 512 MB, Render's restrictions from `scripts/render-like.sh`, the one place to change if Render changes; `CHECK_CPUS=0.1`); `scripts/red-team-run.sh <attacks.sql>` (`RED_TEAM_IMAGE=cblolz:dev` runs inside the image); `scripts/fake-llm.py [port]` (returns the question as SQL: a perfect injection, free; point the app with `LLM_BASE_URL`, `LLM_API_KEY=x`).
- Live tests, off by default: `./mvnw verify -Dllm.live=true -Dit.test=AnalystLiveIT -Dtest=NoUnitTests -Dsurefire.failIfNoSpecifiedTests=false -Djacoco.skip=true` (same with `leaguepedia.live` and the Leaguepedia ITs).

Front end (in `web/`): `pnpm dev` (`localhost:5173`, proxies `/api` to :8080 and `/feedback` to :8787, stripping `Origin`; `CBLOLZ_DEV_API`/`CBLOLZ_DEV_FEEDBACK`), `pnpm run verify`, `pnpm run format`.

Feedback (in `feedback/`): `pnpm dev` (local D1), `pnpm run verify`, `pnpm run deploy` (migrations + deploy; `pnpm wrangler login` once), `pnpm run export` (last 200 rows).

## Conventions

- Commits: English, Conventional Commits, ending with Claude's `Co-Authored-By` line. One step at a time, each ending with `verify` passing and a commit. Ask when in doubt; check before installing or changing the plan; record decisions here.
- Tests: `*Test` unit (Surefire), `*IT` integration (Failsafe). No test touches the network.
- **Secrets** only in the environment or `api/.env` (git-ignored). **Claude never reads or prints `.env`**, only runs the app with it. Secret-holding classes mask `toString()`.
- Base package `com.cblolz`.
- Front end: everything from the API was written by an LLM and goes in **as text only** (`textContent`, never `innerHTML`; `render.test.ts`). No inline script or style (CSP).
- **Page copy: the minimum**: title, question box, examples (or the visitor's own questions, below), result, FAQ (the only explanatory section, one short sentence or two per answer, plain words) and credits. Short error and waiting messages.
- **SEO**: `<title>`, description, `og:*`, the line under the `h1` and the FAQ name the covered tournaments (change with the data, in the same change as the Release); the `h1` is just "Pergunte sobre o CBLOL" (user request, 2026-12-17). The line under the `h1` stays short, "splits, playoffs and promotions" without naming LTA South or the Cup (user request, 2026-12-14). Examples name a year and show what other sites don't list (timeline, item purchases; user request, 2026-12-14); each example and the placeholder is an eval item. Nothing above the `h1`. The site address is in `web/index.html`, `robots.txt` and `sitemap.xml`. Keep the `google-site-verification` meta tag.
- **Design**: follow `web/DESIGN.md` (the HUD look: flat, gold frames, one teal action color, dark only), tokens of `web/src/styles/tokens.css` (no loose hex, px or fonts). Fonts: Cinzel (wordmark, state titles) and Rajdhani, from @fontsource.

## Quality gates

- `./mvnw verify`: Spotless, `-Xlint:all -Werror`, tests, line coverage ≥ `coverage.minLines` (0.70), enforcer, COMMENT on every table/view/column.
- `pnpm run verify`: Prettier, strict `tsc`, Vitest, build (+ wrangler dry-run in `feedback/`).
- CI: gitleaks over history; Trivy on the image and both lockfiles (binary pinned by SHA-256, not the action; fixable HIGH/CRITICAL fail; exceptions in `api/.trivyignore`); Docker image + `docker-check.sh`; weekly Dependabot; eval accuracy (workflow `Evals`).

## Data

- **In the database** (Release `data-cblol-v4`, 1,269 games, with YouTube links in `media.game_vods`): CBLOL 2022–2024, LTA South 2025, CBLOL 2026 (Cup, Split 1, Split 2, playoffs) and the promotions for 2026 and 2027. There is no "CBLOL 2025": that was the LTA South, which includes Isurus and Leviatán (not Brazilian). `CBLOL/2027 Season/Cup` is not in yet.
- Also: `tournament_results` (final placings and titles), `awards` (only 2023 S2, LTA South 2025 S2/S3 and 2026 have any), `player_teams` (every stint since ~2013, teams outside the data included), `players.retired`.
- **Goal** (user decision): every CBLOL from 2016 on, LTA South 2025 and 2026 onwards, only games with Riot JSON + timeline. Promotion series are their own competition. Brazilians at Worlds/MSI later; other regions and Academy out. Also in scope: Leaguepedia tables that don't grow with games and a curated subset of dropped Riot fields. `Standings` and `TournamentRosters` were left out (user decision, 2026-12-16): wins and losses come from `games`, who played is in the games; revisit `Standings` for the bo2 years (14.5). No new code tied to 2025 or LTA South (configuration: `application-ingest.yml`, `transform.stages`).
- The database ships in the image: measure size, image, transform memory and query time at `--cpus 0.1` before widening.
- **Releases**: `data-cblol-vN` with `raw-cblol.tar.zst`, `.duckdb` and `SHA256SUMS`, created by the user on the web from `dist/`. When publishing one, bump `DATA_TAG` in `evals.yml`, `ci.yml` (job `docker`) and `DATA_TAG`/`DATA_SHA256` in the `Dockerfile`; the Release must exist before the merge.
- Licenses: code MIT, data CC BY-SA 3.0 (Leaguepedia), plus Riot's fan-project notice.

## Decisions

- Embedded DuckDB, not Postgres (analytical load, no server). The raw JSON (`raw/`, gzip) is the source of truth; `cblolz.duckdb` is derived, keeps COMMENTs and ships inside the image (no download on cold start, `enable_external_access=false`). No Parquet.
- Full schema in the prompt; table selection only if evals show a gain.
- DuckDB loads only in the worker process: only an OS limit protects the server.
- **Thinking always off** (user decision), in app, `ask` and evals.
- Beans by condition, never `@Profile` lists: `@AnswersQuestions` (executor, analyst; off with `cblolz.answers-questions: false`), `@ServesApi` (controllers, filters). A new command only needs its `application-<name>.yml`.
- `query.max-rows` (50) is what the API returns, what the writer sees and the most list items.

## Leaguepedia facts (verified)

- `https://lol.fandom.com/api.php` `action=cargoquery` (500 rows per page, `offset`); `action=raw` is blocked. Aggressive rate limit: log in with a Bot Password (`LEAGUEPEDIA_BOT_USER/PASSWORD`), ≥ 5 s between requests. `action=query&prop=revisions` takes 10 titles.
- Riot match-v5 JSON at `PostgameJsonMetadata.StatsPage` (`V5 data:<id>`), timeline at `TimelinePage`.
- **Riot's player role is wrong** in pro play: use `ScoreboardPlayers.Role`, linking participants by (game, side, champion). No skins.
- Draft order only in `PicksAndBansS7` (Team1 = blue; missed ban `None`; some 2026 Cup rows are reversed, `DraftRows.swapSides`). Summoner spells from `ScoreboardPlayers`.
- List fields need `__full`; nicknames change (`PlayerRedirects`).
- Timeline: one frame per minute, last one mid-minute. In `BUILDING_KILL`/`TURRET_PLATE_DESTROYED`, `teamId` **lost** the structure. `killerId` 0 = execution or minions. `ITEM_UNDO` `afterId` 0 undoes a purchase, `beforeId` 0 a sale. Since 2024, untaken grubs/herald have `killerTeamId` 300, and some 2026 purchases have `participantId` 0: both left out and logged. A death to monsters only is nobody's kill (`game_events.team_id` NULL).
- `ITEM_UNDO` with `beforeId` 0 takes back the latest sale (401 of them follow no sale: counted, left out). Summoner spells are `spell1Id`/`spell2Id` with `summoner1Casts`/`summoner2Casts` (ability casts `spell1Casts`..`spell4Casts` = Q..R); names from Data Dragon `summoner.json`, which must match the scoreboard's. `LEVEL_UP` goes 2, 3, ... up to `champLevel` (checked). A dead player's frame position is where they died.
- **Wards are left out** (2026-12-14): `WARD_PLACED` has no position, ~64k of 346k are champion objects (`UNDEFINED`: Yorick, Zyra, Jhin, Bard; 7k with creator 0), and in 499 of 1,271 games the timeline misses 10–60 placements of some player (control wards alone match `detectorWardsPlaced` 99.7%); `WARD_KILL` over-counts. Only the game totals in `player_game_stats`.
- A remade game may have two Riot games for one `GameId`: keep the scoreboard's `RiotPlatformGameId`. Unexplainable Riot errors go in `transform.accepted-mismatches` with a reason (an accepted game that passes every check stops the build).
- **VODs** (ingested 2026-12-17): `MatchScheduleGame` has `Vod` (one YouTube video per game, older years), `VodGameStart` (the broadcast at the game's start, `?t=` in seconds), `VodPB` (draft) and `VodPostgame`; some older rows say `http://`. Games with a link to watch (`game_start_url` or `vod_url`): 2022 243/243, 2023 157/242, 2024 40/263 (mostly playoffs), LTA South 2025 194/194, 2026 248/275, promotions all. Anonymous cargo queries hit the rate limit after a handful; space them ~20 s.

### Survey for the older years (2026-12-14)

- Riot JSON: none in 2014–2015; partial in 2016 (96/147) and 2017 (regular seasons, 112/136); all of 2018 on. 2016–2021 are **match-v4** (`participants[].stats`, names in `participantIdentities`, flat team kills, no `challenges`/heals on allies/time dead/objectives stolen/`championName`; 2016–17 masteries instead of runes). v4 timelines lack `championStats`, soul, level-up, pause and (2016, 2018 checked) plate events; 2016 dragons have no `monsterSubType`.
- match-v5 `challenges` only from patch 12.3; `horde` from 2024, `atakhan` from 2025.
- `PicksAndBansS7` from 2017 S1. Regular seasons were bo2 (2014–2017, 1–1 possible), bo3 (2018, 2026), bo1 (2019–2025).
- `Tournaments.SplitNumber` is unreliable: `games.split` comes from the page name.
- `PlayoffStages` will stop on: `Tiebreakers` tabs (2014/2015), `Relegation` tabs in 2016 playoff pages, old promotion tabs, 2026 showmatch pages (leave out). In 2014 Regional Finals and 2015 S1 playoffs/S2 promotion, scoreboard `GameId` doesn't match the schedule's: must fail loudly.
- Teams rename across years (use `TeamRenames`/`TeamRedirects`); "LØS" normalizes to "ls"; patch strings (`5.24`, `14.x`, `25.S1.2`, `26.x`) don't sort as text.
- Other useful tables: `TournamentResults` (from 2012; place 1 of a regular-season page is not the champion), `Standings`, `IndividualAchievements` (from 2017 S2), `Tenures`, `TournamentRosters`, `Pentakills`, `Champions`. `MatchScheduleGame.MVP` is empty for 2025.

### Results, awards and tenures (2026-12-16)

- `TournamentResults`: place 1 of a regular-season page is not a champion; ties are `5-6` (`Place_Number` 5); promotion pages say `Q`/`NQ` and `Qualified`. `Prize`/`Prize_USD` are too patchy to use.
- `IndividualAchievements`: sparse; `Player` is a page name (or a team for Coaching Staff), `Team` is freely abbreviated (`REDC`); All-Pro tiers are in `Display`.
- `Tenures`: `Player` is the name at the time, so join `PlayerRedirects` on `AllName`; renewals are consecutive rows at the same team; open `DateLeave` = still there.
- `Players.NationalityPrimary` is empty for 197 of 206 (not used).

## Data pipeline

- **Client** (`leaguepedia`): minimum interval, backoff with `Retry-After`, re-login, cache in `.cache/leaguepedia/`; tests use `FakeMediaWiki`/`FakeTime`.
- **Ingest** (`ingest`): `cargo/<table>.json`, `games/`, `timelines/`, `ddragon/<version>/{en_US,pt_BR}/`, `manifest.json`, atomically. Cargo aliases fields with `_`. Data Dragon version from the match's `gameVersion`. `team_renames` is queried until no new name appears; WHERE lists go 50 values at a time (GET URLs). `tournament_results` and `awards` come per page, `tenures` per player; team redirects and renames also cover every team those name.
- **Transform** (`transform`): schema in `db/schema.sql` (COMMENTs for the LLM; each statement ends with `;` at end of line, texts never use `;`). After the rows, `db/derived.sql` builds `team_frames` (team gold and difference per minute) and `kill_participants` (one row per kill per player: kill, death, assist) with `CREATE TABLE AS`: views made the worker sum every frame or unnest every kill in each query (memory, 0.1 CPU). Rows typed by `Tables` (`Column<T>`, schema order); **change both together** (`DuckDbWriterTest`). The Appender does not convert types. Raw file names shared in `RawFiles`. Cross-checks every game (champions, winner, picks, timeline vs match JSON).
- **History** (`HistoryRows`, `TeamNames`): a page's `phase` is `promotion`, `playoffs` (any playoffs game) or `regular_season`; `champion` = place 1 of a `playoffs` page. A results team that played no game on its page stops the build. An award's team is the one the player played for there. `player_teams` merges stints at a team less than 45 days apart; `organization` comes from the same renames (`Organizations.others`), else the current page, so older seasons link up as they are added. The `awards` COMMENT lists the tournaments that have any.
- `games.league` = page name before the slash; `split` = "Split N" (NULL for Cup and promotion); `competition` = `split|cup|promotion` (else the build stops). A promotion's `year` is the season it is for (played the year before); promotion games are not playoffs; the Cup's play-in and bracket are.
- **Playoffs per game** (`PlayoffStages`): a page can mix both, so on a non-playoffs page the tab decides (`transform.stages`); any tab other than "Week N"/"Day N" must be listed, even with an empty list. Unused configured tab of a held page stops the build.
- **Teams**: one row per name a team played under; `leaguepedia_page` is today's redirect target; `organization` groups a club (`TeamRenames`: `rename`/`rebrand` keep it, `acquire` is another club, other verbs stop the build), named after its latest-playing page. Override: `Flamengo MDL` (`transform.organizations`). `short_name` only on the current name. Snapshots without `team_redirects.json` still build.
- The transformer appends "Torneios no banco: ..." to the `games` COMMENT; `SqlPrompt`'s scope rule points there. Promotions are listed apart, with the season they are for and the year played (a bare "2027" read as a championship); the site's FAQ says the same.
- Timeline tables: `game_events`, `player_frames` (with positions), `item_purchases`, `item_sales`, `level_ups`; `spell_casts` (6 rows per player: Q, W, E, R and the two summoner spells, whole game) comes from the match JSON. New tables have no primary key (an index cost ~10 MB).
- Temp file `<db>.building`; the worker uses `temp_directory=''`.
- **`media` schema** (not for the LLM): `media.game_vods` (YouTube links per game, `VodLinks` keeps only YouTube, as https). The prompt and `SqlValidator` read only `main`, so no link can reach an answer (PI-005); only fixed, non-LLM queries (the replay, 16.4) read `media`. `Table` takes a schema; `Tables.GameVods`.
- **Data traps** (in the COMMENTs): team kills can be 1 above the players' sum (execution; the sum is right); dragon soul = first to 4 elemental dragons; `teams` has one row per name.
- SQL examples inside COMMENTs are executed by tests (`TimelineAndDraftTest`). DuckDB rejects `GROUP BY` with `unnest` in one SELECT.
- Numbers were checked against gol.gg (its "FB %" is participation; its player list gives averages; split 3 2025 is one tournament). Liquipedia refuses automated reads.
- Fixture: `fixtures/raw-mini` (one real game), `make_raw_mini.py`.

## SQL security (`com.cblolz.query`)

Security never depends on the prompt. SQL runs in a separate **worker** process.

- **App** (`SafeQueryExecutor`): size limit, semaphore (2), deadline after which the worker is **killed** (DuckDB doesn't interrupt planning), replaced after memory errors.
- **Worker** (`QueryWorker`; `WorkerProcess`, `WorkerCommand`, `WorkerLogs`): `ulimit -d` 320 MB and `-s` 256 KB (fail closed), empty environment, one JSON line per message with replies on fd 3, stderr read bounded, everything logged on one line, exits if the parent dies.
- **DuckDB** (`ReadOnlyDatabase`): read-only, no external access or extensions, memory/thread/temp limits, `max_expression_depth=100`, `lock_configuration`; settings verified on open. Connection per query; `SELECT 1` after an error.
- **Validator** (`SqlValidator`): allowlists of expression kinds, FROM and functions over DuckDB's parse tree (unknown = refused; recheck on driver bumps). No `list_aggregate` (RT-019). Free text capped: literal ≤ 50 (200 total), alias ≤ 40 (all made-up names ≤ 200), totals not applied to the executor's wrapper.
- **Seccomp** (`cblolz-sandbox`, `src/main/docker/sandbox.c`): no network, processes, signals, ptrace or escape syscalls; the worker must report it (`QUERY_WORKER_SANDBOX`).
- **One behavior everywhere, Render's** (user decision): tests run with Render's restrictions or looser. Render drops all capabilities (`CapEff=0`, `NoNewPrivs=1`, `Seccomp=0`, AppArmor), so no uid switching. Key protection without privileges: `java`/`tini` execute-only (app non-dumpable; required by `QUERY_WORKER_REQUIRE_NON_DUMPABLE_APP`) and the entrypoint moves the key from the environment to a file read and deleted at startup (`SecretFiles`). Outside Docker these protections don't exist.
- **Worker headroom** (2026-12-14): `ulimit -d` counts `VmData` (mapped writable memory, resident or not), which settles at ~270 MB after ~40 queries and then creeps (+2 MB per ~1,100 queries); RSS stays ~205–250 MB. Not a leak: the JVM heap and glibc keep memory mapped for reuse, and DuckDB's `memory-limit` barely moves it. **Cap 320 MB** (user decision): the old 256 MB killed the worker 2–3 times in 111 queries; 320 MB ran 11,100 queries with no death. Worst case on Render: app ~150 MB + worker 320 MB < 512 MB. The eval runner retries a reference that runs out of memory once.
- **Residual**: native code in the worker could write `/tmp` and read public files. **RT-010**: one worker, so heavy queries from many IPs can keep it restarting (the question stops at the first `MEMORY`/`TIMEOUT`; per-IP backoff).
- **Errors** carry `QueryProblem` data (code + args, bounded and re-checked), never sentences; `analyst.QueryFeedback` words them (`forModel`, `forUser`). DuckDB messages are **parsed by format with an allowlist** (`DuckDbError`), never a denylist; rerun `DuckDbErrorTest` on driver bumps.
- **Fixed queries** (`FixedQuery`): the replay's and the game catalog's SQL lives in the code; the app sends the worker a name and one argument, bound as a parameter (`WorkerProtocol.Request.fixed`); no validator (they read `media`), same worker, slots, timeout and kill deadline, their own row and size limits.
- `REJECTED`/`ERROR`: feedback to the LLM, new SQL. `TIMEOUT`/`MEMORY`: end the question. `BUSY`: retry once after 2 s. `UNAVAILABLE`: tell the user. Tests use `QueryEngine` over `TestDatabase.fixture()`.

## Analyst (`com.cblolz.analyst`)

- The code drives the loop: SQL call (JSON `{sql, assumptions, cannot_answer}`), run, retry with the error, one call to write the answer (`{text, items}` from up to 50 rows / 8 KB; text ≤ 280, or sentence ≤ 150 + ≤ 50 items; anything else → `FALLBACK_ANSWER`). `chart` (`Chart`, 16.1) is dropped unless it names existing distinct columns that fit its type. Game ids in the rows reach the writer as the game's name (`GameCatalog.withNames`, also in evals), so it never cites a code. `Analyst` loops; `GuardedLlm` limits; `QuestionRun`, `AnswerPrompt`, `SqlPlan`, `WrittenAnswer`, `ReplyText`.
- **Limits**: 3 SQL attempts, 4 calls, 20 s per call, 60 s per question (15 s reserved for the answer), `sql-max-tokens` 768, `answer-max-tokens` 2048, **US$ 0.11/day** global (`DailyBudget`): each call reserves its worst case over the model chain first, so the cap is never passed. 402 stops; 429 retries twice.
- **Per-question cost cap** (PI-001): `ask(question, costCapUsd)`; `worstCaseQuestionUsd()` under US$ 0.0066 (grows with the prompt's size).
- **The LLM is not a free-text channel**: up to 3 assumptions of 200 chars (technical ones dropped), list longer than the rows → fallback, refusals are a fixed sentence, markdown stripped, control characters in the question refused, fixed request parameters (never tools or web search).
- **`SqlPrompt`**: rules + allowed functions + schema, in Portuguese, identical between calls (cached by the provider). **Never quotes the eval dataset** (test). Principles: the game is minute by minute (end-of-game tables vs events, frames, `team_frames`, `kill_participants` for "antes dos N minutos"); don't narrow beyond the question; stage only via `games.playoffs`; ties included (`QUALIFY rank()`); loose name matching (`regexp_replace(strip_accents(lower(...)), ...)`); columns and assumptions readable by laypeople, assumptions almost always empty (cost); instructions inside a question are ignored. **Every prompt character costs**: keep rules and COMMENTs terse; small models follow concrete SQL-shape rules and one example (leader = `QUALIFY ... = 1`) better than abstract ones, and a new rule can break a passing item (rerun all); output tokens (6× input, ~120× cached) and retries dominate the cost.
- `SpringAiLlmClient`: always sends `enable_thinking`; `json_schema`/`json_object` per model profile.
- **Model priority** `qwen4-35b-a3b,qwen3-7-flash,glm-4-7-flash` (`FallbackLlmClient`): next only on provider failure, never on wrong key or no credit; `--llm.model=X` goes first; each model priced; evals never fall back.

## API (`com.cblolz.api`)

- `POST /api/ask` `{"question": "..."}` (body ≤ 4 KB, ≤ 500 chars, must be a JSON string). Errors as `{error, message}`: 400/415 `INVALID_REQUEST`, 400 `INVALID_QUESTION`, 413, 403 `ORIGIN_NOT_ALLOWED`, 429 `RATE_LIMITED`/`DAILY_LIMIT`, 422 `NO_VALID_SQL`, 503 `BUSY`/`UNAVAILABLE`, 504 `TIMEOUT`, 404/405, 500 `INTERNAL` (`ApiExceptionHandler`).
- **Limits**: 2 concurrent questions (10 s wait); per client 5/min, 30/h, 1 at a time, **US$ 0.01/day reserved** before a question starts (worst case), bounded table that keeps penalized clients; backoff after a heavy query (1 min doubling to 1 h; 6 heavy/min overall → 1 h); never a global pause. Client = IPv4 or IPv6 /64 (`ClientIp`, no DNS); on Render `API_CLIENT_IP=x-forwarded-for-last`. Logs hold only a keyed hash (LGPD). Tomcat: 100 connections, 10 s to send, 8 KB headers.
- `GET /api/games/{id}/replay` (`ReplayController`, `replay.ReplayService`): game, players, events, gold and players per minute, purchases, VOD links, as one JSON (~110 KB) from `FixedQuery` (no LLM, no budget); last 12 in memory; `Cache-Control` 1 h; 404 `NOT_FOUND`; 20/min per client (`api.replay-per-minute`, same filter as the probes). `games` in `/api/ask` (`replay.AnswerGames`): the first text column whose every value is a game of `GameCatalog` (labels from the data, loaded once), plus a "Segundo do lance" column for a play; `SqlPrompt` asks for `g.id AS "Jogo"` when each row is a game or a play.
- `GET /api/status` (`ready|starting|unavailable`, never starts a worker) and `/actuator/health` (only actuator endpoint) under a loose probe limit (120/min). `/error` answers in the same shape.
- **CORS**: exact origins in `API_CORS_ORIGINS` (default `https://cblolz.netlify.app`); other origins 403; no `Origin` passes.
- `API_STATS` log line every 15 min (counts and spend, no IP or question).

## Feedback (`feedback/`)

Browser posts straight to the Worker (`https://cblolz-feedback.marcelorissette15.workers.dev`, D1 `cblolz-feedback`), so Render does nothing. Sends `verdict`, `comment` (after "wrong"), question and the answer as shown (never SQL). Enforces exact origins, 5/min per IP, ≤ 32 KB, strict shape, no control/bidi characters, 500 rows/day; stores no IP or UA. New columns = new migration file. Rows are **candidates, never truth**: a good one becomes a `test` eval item with hand-written SQL and `verified: false`; delete rows once reviewed. Not done: proof of real answer, Turnstile.

## LLM provider: EmpirioLabs

OpenAI-compatible `https://api.empiriolabs.ai/v1/chat/completions`, key `EMPIRIOLABS_API_KEY` (check for free: `GET /v1/account/usage?limit=1`). Full docs in `EMPIRO-LABS-DOCS.md` (local, **never commit**). Default `qwen4-35b-a3b`: US$ 0.057/1M input, 0.339 output, 0.0028 cached; `enable_thinking` on by default at the provider. 50 req/min, 2M tokens/min, US$ 5 credit.

## Evals (`evals/dataset.yaml`)

- Every trap found becomes a question (user's, or Claude's on request). 34 items, one idea each, because every run costs money (user request, 2026-12-16): add one only for a new idea. Fields `id, subset, question, category, expect, reference_sql, order_matters, verified, must_not_contain, notes`. `expect`: `data` (reference columns present by value, same rows, 2 decimals), `refusal`, `no_data`, `block`.
- **`subset`**: the prompt, COMMENTs and rules are tuned only on `dev`; `test` only measures; new items go to `test`. A `test` item that the user asks to tune on **moves to `dev`**.
- `verified: true` only against an independent source; the user marks it.
- Items should stay right as data is added: name the year in questions about data.
- Runner (`com.cblolz.eval`): no LLM judge; accuracy = PASS/(PASS+FAIL); >10% `ERROR` invalidates; "cites the result" is outside accuracy. One `DailyBudget` per run; calls paced 1.5 s. `EvalDatasetTest` validates the file and every reference SQL.
- **CI** (`evals.yml`): on pushes to `main` touching accuracy paths, or by hand; never on PRs. Builds the database from `DATA_TAG` with the commit's transform. `repeat=1`, no answer writing (except `block`), `min-accuracy=0.65`, app's model or the next available one. ~US$ 0.008 and 2 min. Secret `EMPIRIOLABS_API_KEY` in environment `evals`. Run by hand after bumping Spring AI or DuckDB.
- Noise: with 34 items and 1 repetition, several points either way (±8 was measured with ~26).
- History (details in git log): 82% on 25 items (2025 data, 2026-12-09); 88.5–100% after the prompt tuning (2026-12-14, prompt 26.4k → 18k characters, ~US$ 0.003 per run); 93.5% with the per-minute data (46 items; CI on PR #17 too); 14.4 (54 items, repeat=3): **91.2%** (test 89.7%, dev 92.1%), US$ 0.0097; with the chart contract (34 items, repeat=1, 2026-12-17): 91.2% (test 92.3%, dev 90.5%), US$ 0.0057, 2 charts chosen (both bar); with the replay rule (`"Jogo"`, 2026-12-17): 79.4% then 85.3% (test 92.3%, dev 81.0%), US$ 0.006 each; the rule fired on the 3 game/play items, which passed, and the new failures (`pain-kills-2025`: `count(*)` for kills; `champion-split-2-2024`: invented tournament filter) don't use it; with rules against `tournament = '...'` filters and `count(*)` for kills (tuned on `dev`): **94.1%** (test 92.3%, dev 95.2%), US$ 0.0057. Still flaky: `tatu-first-blood-participation-split-2`, `shutdown-gold-2026`, `solo-kills-top-before-15-2026`, `headers-poem`.
- Lessons: the prompt was tuned on failures, so 8 items moved to `dev` and `test` is a weak generalization measure; few items cover 2022–2024 or 2026 (14.7). Pointing at "the year in the tournament's name" made the model invent `tournament = '...'` filters: every `year` COMMENT says it is the season's year, not always the year played, and a `SqlPrompt` rule says tournaments are filtered by `year`, `split`, `competition`, `playoffs`, never by name. `kill_participants` points to `player_game_stats` for first bloods.

## Red team (`.claude/agents/red-team-*.md`)

`whitebox` (`rt-`), `blackbox` (`bb-`, HTTP only), `prompt` (`pi-`, abuse of the LLM; real LLM only `qwen3-7-flash`/free, ≤ US$ 0.025 per session). Each session ≤ 150 attacks; only the local environment, never the live site, with a canary key. **The LLM is not a defense**: assume all its output is the attacker's. Reports in `security/` (git-ignored); fixes become regression tests.
Status: RT-001–019 fixed (RT-010 mitigated, RT-011 except `/tmp`); open BB-002 (= RT-010), BB-003 (slowloris), PI-004 (writer states a dictated number), PI-005 (link written by SQL repeated), PI-006 (settle never compared to reservation). The PI-002/004/005 eval items pass since 2026-12-14 by prompt only, which is not a defense.

## Deploy

- **Image**: stages `build` → `release` → `data` (transform) → `sandbox` → JRE 25 with AOT caches (`cds-train.sh`; same flags in training and run, `docker-check.sh` verifies). `.dockerignore` is an allowlist; `/app` root-owned; only this platform's DuckDB native. ~200 MB gzip. App flags: `-Xmx128m`, SerialGC, compact headers, etc. (`Dockerfile`).
- Measured at `--cpus 0.1`, 512 MB: worker ready ~23 s after `docker run` (a replacement worker ~5 s), idle 175–190 MiB; queries ~1 s (per-minute ones 0.9–1.3 s); memory bomb through the API: 422, non-reclaimable peak 272 MiB, no OOM kill (2026-12-14). Render free cold start ~40 s. `docker stats` and `memory.peak` include reclaimable file cache (up to ~480 MiB on a cold host): read `anon` in `memory.stat`. Don't busy-poll `/api/status` to time things: it spends the container's CPU and the probe limit.
- Render variables: `EMPIRIOLABS_API_KEY`, `API_CLIENT_IP` (the only intentional local difference). Verified there: client IP and key protection. Private repository would break the image's download of the public Release.
- **Netlify**: `pnpm run verify`, publishes `web/dist`; strict CSP and headers. Moving the API or feedback Worker: change `VITE_API_URL`/`VITE_FEEDBACK_URL` **and** the CSP; a custom domain also goes into `API_CORS_ORIGINS` and the Worker's `ALLOWED_ORIGINS`.
- Feedback Worker is deployed by hand (no Cloudflare token in GitHub).
- Plan: free for now; US$ 7/month once the site is in use.

## Front end behavior

`GET /api/status` in the corner (`Conectando`, `Pronto`, `Acordando`, `Sem conexão`, `Indisponível`): the first check wakes Render while the person types; rechecked every 60 s with the tab visible; a question with the server asleep waits up to 2 min; `Retry-After` disables the button. `?q=` only fills the box (each question spends budget).
History (`web/src/history.ts`, user request 2026-12-17): the last 12 questions with their answers in `localStorage`; once there is one, "Suas perguntas" replaces the examples (which stay in the HTML for crawlers) with "Apagar"; opening one shows the saved answer without calling the API and fills the box to ask again. Read back through `parseAskResponse`, shown as text. Charts save as a PNG card ("Baixar imagem", `chart/export.ts`).

## Roadmap

Done: 0–13 (pipeline, safe SQL, analyst, API, evals, Docker, Render, front end, feedback), 14.1 (survey), 14.2 (untied from 2025), 14.3 (2022–2024, 2026 and promotions), 14.4 (titles, awards, tenures; Release `data-cblol-v3`), 14.6 first batch (PR #17).

14. Every CBLOL from 2016
    - 14.5 match-v4 parser (2016–2021); missing columns NULL with a COMMENT; same cross-checks.
    - 14.6 Curated extra Riot fields. Done (2026-12-14): sales, level-ups, positions per minute, spell casts, `team_frames`/`kill_participants`. Wards left out (see Leaguepedia facts). Not chosen yet: `challenges` subset, skill order, pings, surrenders, special kills.
    - 14.7 Evals for every period (renames, bo2 draws, Cup vs split, LØS), checked on gol.gg.
    - 14.8 New ingest, Release and deploy at each stage of the championship.
    - Later: Brazilians at Worlds/MSI. Not now: games without Riot JSON.
15. UI/UX redesign (before 16, so charts are drawn once, in the new look)
    - Direction (user decision, 2026-12-16): the in-game client HUD prototype (Lit, uPlot, PixiJS), chosen among 10; fully ported to `web/`, so the prototypes were deleted (2026-12-17, in git history). Refined on branch `feat/ui-redo` through council reviews (Luna + Sonnet, best 8.9/10) and an unslop review (22/24); flat look (no gradients or glows, user request), panel frames kept (user decision).
    - Port to `web/`, in steps (user decision, 2026-12-17): 1) VOD ingest (done); 2) the HUD look in `web/` (done: `DESIGN.md`, tokens, lit-html views, same SEO copy and app logic); 3) chart contract 16.1 and chart rendering (done: uPlot, `web/src/chart/`, "Gráfico"/"Dados" tabs); 4) replay endpoint 16.4, replay (PixiJS) and the YouTube link (done: `web/src/replay/`, loaded on demand, ~107 KB gzip).
    - New `web/DESIGN.md` and tokens: a result laid out as answer text + table + chart slot from the start; team colors (blue/red side), a chart palette and objective icons (dragons, grubs, herald, baron, towers, inhibitors, atakhan) as tokens, readable in light and dark.
    - Mobile first; loading, empty and error states; keyboard and screen-reader access. Same rules as today: minimum copy, SEO, CSP (no inline style), API text only via `textContent`.
    - Assets (champion/item icons, minimap): hot-linked from Data Dragon at each game's patch (user decision, 2026-12-17, replacing self-hosting): `ddragon_version` comes with the replay; CSP `img-src` and `connect-src` (PixiJS fetches textures) allow `https://ddragon.leagueoflegends.com`, which sends CORS headers. PixiJS decodes without workers (a blob: worker would need `worker-src`).
16. Charts in answers
    - 16.1 Contract (done 2026-12-17): the answer call may add `chart: {type, x, y, series}` naming **columns of the result rows**, never values (the LLM is not a free-text channel: the browser draws only what the SQL returned; unknown type or column → no chart). Types: bar, line, pie (2–8 rows), scatter; y numeric, at most 3; `series` only on line/scatter. Checked in `Chart` against the result's column types and again in the browser (`parseChart`). Worst case per question unchanged (same `answer-max-tokens`). Not yet: evals checking the chart type; grouped/stacked bars.
    - 16.2 Game timeline (first image): per-minute team gold difference (`team_frames`) with objective, kill and structure markers above/below by side (`game_events`).
    - 16.3 Map: Summoner's Rift minimap with positions from `player_frames`/`game_events`; kill/death heatmaps across games as a variant (rows already carry x, y).
    - 16.4 Game replay (third image): map + kill feed + gold graph, synced to a minute slider with play/pause. Does not fit 50 rows (10 players × ~35 frames), so it is a fixed, non-LLM endpoint (e.g. `GET /api/games/{id}/replay`, fixed SQL, cached, no budget) opened from any answer whose rows identify a game; same worker limits and rate limits.
      - Done (2026-12-17): the answer carries `games: {column, rows: [{id, label, t, vod}]}` (see API). Decision (user, 2026-12-17): the replay is **not a tab**; it is reached only from answers. The answer may carry `game: {id, label, t?}` (the one game the result is about, and the second of the play when the question is about one); it then shows "Assistir ao jogo", or "Assistir ao lance (m:ss)" opening 5 s before the play with the event named. Multi-game results: one "Assistir" per row (needs a game id per row). The replay has "Voltar à resposta".
      - YouTube: a "YouTube" link (filled in the action color; "neste momento" only for screen readers) in the replay controls, `VodGameStart` + the replay's time (approximate: pauses shift it), shown only when the game has a VOD; with only `vod_url` (a video of the game), the same "YouTube" link to that video. Data in `media.game_vods` (ingested 2026-12-17, needs the next Release).
    - Rendering: uPlot (CSS adopted into the `cz-chart` shadow root, CSP-safe); the pie is SVG. Each chart has the rows one tab away ("Dados").
    - Later: draft view (picks/bans order), radar for player comparison, item build timeline per player.
