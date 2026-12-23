# CLAUDE.md — cblolz

cblolz is a pocket CBLOL analyst: the user asks in Portuguese, an LLM writes SQL, the SQL runs on a read-only DuckDB, and `POST /api/ask` returns `{answer, items, assumptions, data, notes, chart, games}` (the SQL stays on the server); `GET /api/games/{id}/replay` replays a game an answer names.

Folders: `api/` backend (Java, Maven, Dockerfile, scripts, evals, data; Render, Root Directory `api`), `web/` front end (Vite + TypeScript; Netlify, `netlify.toml` at the root, base `web`), `feedback/` Cloudflare Worker + D1 (right/wrong on answers). `docs/SECURITY.md` is the public security summary. **Backend commands and paths are relative to `api/`.** History and the reasons behind past changes are in `git log`.

## Status (2026-12-19)

Live and complete: data pipeline (Leaguepedia → raw JSON → DuckDB), sandboxed SQL, analyst loop, API, evals in CI, Docker on Render, feedback Worker, the HUD front end (Lit), charts in answers (16.1) and the game replay with gold chart, objective markers, minimap and YouTube link (16.2–16.4). Data: Release `data-cblol-v4` (CBLOL 2022–2024, LTA South 2025, CBLOL 2026, promotions for 2026/2027). Evals: 86.1–88.9% on the 36-item set (4 check the chart; repeat=2; dev 95–97.5%) with the leaner prompts of 2026-12-19, against 80.6–83.3% before. Next steps: see **Roadmap**.

## Language (user decision)

- **English (US)** for everything that does not reach the user: code, comments, logs, tests, scripts, CI, docs, this file, red team agents, the eval dataset's fields/ids/notes, reports.
- **Portuguese (pt-BR)** for what the user sees or what talks to the LLM: the website, `answer`/`assumptions`/`message`, `SqlPrompt`, the schema COMMENTs, `analyst.QueryFeedback` (the query layer has no Portuguese) and the eval questions. Changing any of these changes accuracy: rerun the evals.
- Database names and category values are English (`side` = 'blue', `role` = 'support', `league` = 'LTA South'); COMMENTs translate the question's terms.

## Stack (pinned versions)

- **Always the latest LTS** of Java and Node (user request), pinned in `{api,web,feedback}/.tool-versions`.
- Java 25 (Temurin; `--release 25` and enforcer; images pinned by digest), Maven Wrapper → Maven 3.10.2 (SHA-256 pinned). Spring Boot 3.5.16, Spring AI 1.1.8 (only `spring-ai-openai`, no starter), duckdb_jdbc 2.0.1.0.
- Pins above the BOM for Trivy findings: `tomcat.version`, `jackson-bom.version` (remove once Spring Boot's catches up), `libc6 libc-bin locales login passwd` in the final image's `apt-get install`. Spring Framework 6.2's four findings (fixed only in 7.x, don't apply) are in `api/.trivyignore` with the reason.
- Node 26, pnpm 12 (`packageManager`, `PNPM_VERSION` in `netlify.toml`; pnpm only). Vite 8, TypeScript 7 strict, Vitest 5 + happy-dom, Prettier, self-hosted fonts. No app framework; libraries over hand-rolled code (user decision): lit-html for views, uPlot for charts, PixiJS for the replay map.
- `feedback/`: wrangler 4, no runtime dependencies, `ws` overridden in `pnpm-workspace.yaml` for a GHSA (remove once miniflare depends on ≥ 8.23.0).
- Deploy: Render free (512 MB, 0.1 CPU): the app must stay light.

## Local environment (user decision)

CachyOS (Arch) with **mise**, which reads `.tool-versions` (keep them; no `mise.toml`). pnpm: `mise use -g pnpm@<packageManager version>` (Node 26 has no Corepack). Never suggest `apt` or `brew` for this machine (`pacman`); `apt-get` is right inside the Dockerfile and CI.

## Commands

Backend (in `api/`):

- `./mvnw verify`: every gate (what CI runs). `./mvnw spotless:apply`: format.
- `./mvnw spring-boot:run -Dspring-boot.run.profiles=ingest`: raw data of the pages in `application-ingest.yml` into `raw/cblol/` (~40 min first time, cached after). Quick check of new pages: `-Dspring-boot.run.arguments="--ingest.sample-games-per-tab=1 --ingest.output-dir=raw/sample"`, then transform with `--transform.raw-dir=raw/sample --transform.output=data/sample.duckdb`.
- `... profiles=transform`: builds `data/cblolz.duckdb` from `raw/` and the replays next to it, `data/replays/` (deterministic content, ~30 s, 50 + 15 MB, runs in `-Xmx600m`). Stops if Leaguepedia and Riot disagree.
- `... profiles=ask -Dspring-boot.run.arguments="--question='...' --llm.model=X"`: one question with the real LLM (spends credit).
- `... profiles=eval -Dspring-boot.run.arguments="--eval.models=a,b --eval.repeat=2"`: evals with the real LLM (spends credit, capped by `--eval.budget-usd`), report in `evals/report/`. Filters `--eval.subsets|categories|ids`; `--eval.write-answers=false` as in CI; `--eval.min-accuracy`.
- `scripts/package-data.sh` (pack for a Release), `scripts/fetch-data.sh [tag]` (download it, by default the Dockerfile's; `GH_TOKEN` uses `gh`; without the replays, which the transform writes). `scripts/refresh-data.sh [--force]` (next Release from the latest one plus the new games, into `build/refresh/out`; needs the jar) and `scripts/publish-data.sh` (creates the Release and its PR): what the `Data refresh` workflow runs.
- `docker build -t cblolz:dev --build-context release=dist .`; `scripts/docker-check.sh cblolz:dev` (~74 checks under Render's restrictions from `scripts/render-like.sh`, the one place to change if Render changes; `CHECK_CPUS=0.1`); `scripts/red-team-run.sh <attacks.sql>` (`RED_TEAM_IMAGE=cblolz:dev` runs inside the image); `scripts/fake-llm.py [port]` (returns the question as SQL: a perfect injection, free; point the app with `LLM_BASE_URL`, `LLM_API_KEY=x`).
- Live tests, off by default: `./mvnw verify -Dllm.live=true -Dit.test=AnalystLiveIT -Dtest=NoUnitTests -Dsurefire.failIfNoSpecifiedTests=false -Djacoco.skip=true` (same with `leaguepedia.live` and the Leaguepedia ITs).

Front end (in `web/`): `pnpm dev` (`localhost:5173`, proxies `/api` to :8080 and `/feedback` to :8787, stripping `Origin`; `CBLOLZ_DEV_API`/`CBLOLZ_DEV_FEEDBACK`), `pnpm run verify`, `pnpm run format`.

Feedback (in `feedback/`): `pnpm dev` (local D1), `pnpm run verify`, `pnpm run deploy` (migrations + deploy; `pnpm wrangler login` once), `pnpm run export` (last 200 rows).

## Conventions

- Commits: English, Conventional Commits, ending with Claude's `Co-Authored-By` line. One step at a time, each ending with `verify` passing and a commit. Ask when in doubt; check before installing or changing the plan; record decisions here.
- Tests: `*Test` unit (Surefire), `*IT` integration (Failsafe). No test touches the network.
- **Secrets** only in the environment or `api/.env` (git-ignored). **Claude never reads or prints `.env`**, only runs the app with it. Secret-holding classes mask `toString()`.
- Base package `com.cblolz`.
- Front end: everything from the API was written by an LLM and goes in **as text only** (`textContent`, never `innerHTML`; `render.test.ts`). No inline script or style (CSP).
- **Page copy: the minimum**: title, question box, examples (or the visitor's own questions), result, FAQ (the only explanatory section, one or two short plain sentences per answer) and credits. Short error and waiting messages.
- **SEO**: `<title>`, description, `og:*`, the line under the `h1` and the FAQ name the covered tournaments (change them with the data, in the same change as the Release). The `h1` is just "Pergunte sobre o CBLOL"; the line under it stays short, "splits, playoffs and promotions", without naming LTA South or the Cup (user requests). Examples name a year and show what other sites don't list (timeline, item purchases); each example and the placeholder is an eval item. Nothing above the `h1`. The site address is in `web/index.html`, `robots.txt` and `sitemap.xml`. Keep the `google-site-verification` meta tag.
- **Design**: follow `web/DESIGN.md` (HUD look: flat, no gradients or glows, gold panel frames, one teal action color, dark only, mobile first, keyboard and screen-reader access), tokens of `web/src/styles/tokens.css` (no loose hex, px or fonts). Fonts: Cinzel (wordmark, state titles) and Rajdhani, from @fontsource.

## Quality gates

- `./mvnw verify`: Spotless, `-Xlint:all -Werror`, tests, line coverage ≥ `coverage.minLines` (0.70), enforcer, COMMENT on every table/view/column.
- `pnpm run verify`: Prettier, strict `tsc`, Vitest, build (+ wrangler dry-run in `feedback/`).
- CI: gitleaks over history; Trivy on the image and both lockfiles (binary pinned by SHA-256; fixable HIGH/CRITICAL fail; exceptions in `api/.trivyignore`); Docker image + `docker-check.sh`; weekly Dependabot; eval accuracy (workflow `Evals`).

## Data

- **In the database** (Release `data-cblol-v4`, 1,269 games): CBLOL 2022–2024, LTA South 2025, CBLOL 2026 (Cup, Split 1, Split 2, playoffs) and the promotions for 2026 and 2027. Also `tournament_results` (placings, titles), `awards` (only 2023 S2, LTA South 2025 S2/S3 and 2026), `player_teams` (every stint since ~2013), `players.retired`, and YouTube links in `media.game_vods`. There is no "CBLOL 2025": that was the LTA South, which includes Isurus and Leviatán (not Brazilian). `CBLOL/2027 Season/Cup` is configured and enters with its first games (2027-01-23).
- **Goal** (user decision): every CBLOL from 2016 on, LTA South 2025 and 2026 onwards, only games with Riot JSON + timeline. Promotion series are their own competition. Brazilians at Worlds/MSI later; other regions and Academy out. Also in scope: Leaguepedia tables that don't grow with games and a curated subset of dropped Riot fields. `Standings` and `TournamentRosters` left out (user decision): wins and losses come from `games`; revisit `Standings` for the bo2 years (14.5). No new code tied to one year or league (configuration: `application-ingest.yml`, `transform.stages`).
- The database ships in the image: measure size, image, transform memory and query time at `--cpus 0.1` before widening.
- **Releases**: `data-cblol-vN` with `raw-cblol.tar.zst`, `.duckdb` and `SHA256SUMS`. The tag and SHA-256 live only in the `Dockerfile` (`ci.yml`, `evals.yml` and `fetch-data.sh` read them there; the workflow's token cannot edit workflow files).
- **Data refresh** (`data-refresh.yml`, user decision 2026-12-21: the workflow publishes the Release, the user merges): Mondays and Tuesdays 9:17 in Brasília, or by hand (`dry-run`, `force`). No new games: stops after a few requests. Otherwise downloads only the new games, builds database and image, opens (or adds to) the PR on `data/refresh` and publishes the next Release; nothing reaches the site before the merge. `Completeness` compares the schedule with the scoreboards: a finished series without all its games, or a game without Riot data, publishes nothing (red run; the next one tries again). VOD links, placings and awards come later without new games: run with `force`. The Leaguepedia login is in environment `data` (only `main`), in a job that cannot write; the job that writes has no login. A tournament's first games: the PR says to update the site copy.
- Licenses: code MIT, data CC BY-SA 3.0 (Leaguepedia), plus Riot's fan-project notice.

## Decisions

- Embedded DuckDB, not Postgres. The raw JSON (`raw/`, gzip) is the source of truth; `cblolz.duckdb` is derived, keeps COMMENTs and ships inside the image (no download on cold start, `enable_external_access=false`). No Parquet.
- Full schema in the prompt; table selection only if evals show a gain.
- DuckDB loads only in the worker process: only an OS limit protects the server.
- **Thinking always off** (user decision), in app, `ask` and evals.
- Beans by condition, never `@Profile` lists: `@AnswersQuestions` (executor, analyst; off with `cblolz.answers-questions: false`), `@ServesApi` (controllers, filters). A new command only needs its `application-<name>.yml`.
- `query.max-rows` (50) is what the API returns, what the writer sees and the most list items.

## Leaguepedia facts (verified)

- `https://lol.fandom.com/api.php` `action=cargoquery` (500 rows per page, `offset`); `action=raw` is blocked. Aggressive rate limit: log in with a Bot Password (`LEAGUEPEDIA_BOT_USER/PASSWORD`), ≥ 5 s between requests (anonymous: ~20 s). `action=query&prop=revisions` takes 10 titles. List fields need `__full`; cargo aliases fields with `_`.
- Riot match-v5 JSON at `PostgameJsonMetadata.StatsPage` (`V5 data:<id>`), timeline at `TimelinePage`.
- **Riot's player role is wrong** in pro play: use `ScoreboardPlayers.Role`, linking participants by (game, side, champion). Summoner spells from `ScoreboardPlayers`; names from Data Dragon `summoner.json`, which must match. No skins.
- Draft order only in `PicksAndBansS7` (from 2017 S1; Team1 = blue; missed ban `None`; some 2026 Cup rows are reversed, `DraftRows.swapSides`).
- Nicknames change (`PlayerRedirects`); teams rename (`TeamRenames`/`TeamRedirects`); "LØS" normalizes to "ls"; patch strings (`5.24`, `14.x`, `25.S1.2`, `26.x`) don't sort as text. `Tournaments.SplitNumber` is unreliable: `games.split` comes from the page name.
- Timeline: one frame per minute, last one mid-minute; a dead player's frame position is where they died. In `BUILDING_KILL`/`TURRET_PLATE_DESTROYED`, `teamId` **lost** the structure. `killerId` 0 = execution or minions; a death to monsters only is nobody's kill (`game_events.team_id` NULL). Since 2024, untaken grubs/herald have `killerTeamId` 300, and some 2026 purchases have `participantId` 0: both left out and logged.
- `ITEM_UNDO`: `afterId` 0 undoes a purchase, `beforeId` 0 takes back the latest sale (401 follow no sale: counted, left out). `LEVEL_UP` goes 2.. `champLevel`. Spell casts: `spell1Casts`..`spell4Casts` = Q..R, `summoner1Casts`/`summoner2Casts` for `spell1Id`/`spell2Id`.
- **Wards are left out**: `WARD_PLACED` has no position, many are champion objects, and timelines miss placements in ~40% of games; `WARD_KILL` over-counts. Only the game totals in `player_game_stats`.
- A remade game may have two Riot games for one `GameId`: keep the scoreboard's `RiotPlatformGameId`. Unexplainable Riot errors go in `transform.accepted-mismatches` with a reason (an accepted game that passes every check stops the build).
- **VODs**: `MatchScheduleGame` `Vod` (one video per game, older years), `VodGameStart` (broadcast at the game's start, `?t=` seconds), `VodPB`, `VodPostgame`; some say `http://`. Coverage is patchy in 2023–2024.
- `TournamentResults`: place 1 of a regular-season page is not the champion; ties are `5-6` (`Place_Number` 5); promotion pages say `Q`/`NQ`/`Qualified`; prizes too patchy. `IndividualAchievements`: sparse, `Player` is a page name (or a team for Coaching Staff), `Team` freely abbreviated, All-Pro tiers in `Display`. `Tenures`: `Player` is the name at the time (join `PlayerRedirects` on `AllName`), renewals are consecutive rows, open `DateLeave` = still there. `Players.NationalityPrimary` mostly empty (not used). `MatchScheduleGame.MVP` empty for 2025.

### For the older years (14.5)

- Riot JSON: none in 2014–2015; partial in 2016 (96/147) and 2017 (regular seasons, 112/136); all from 2018. 2016–2021 are **match-v4** (`participants[].stats`, names in `participantIdentities`, flat team kills, no `challenges`/heals on allies/time dead/objectives stolen/`championName`; 2016–17 masteries instead of runes). v4 timelines lack `championStats`, soul, level-up, pause and plate events; 2016 dragons have no `monsterSubType`. v5 `challenges` only from patch 12.3; `horde` from 2024, `atakhan` from 2025.
- Regular seasons were bo2 (2014–2017, 1–1 possible), bo3 (2018, 2026), bo1 (2019–2025).
- `PlayoffStages` will stop on: `Tiebreakers` tabs (2014/2015), `Relegation` tabs in 2016 playoff pages, old promotion tabs, 2026 showmatch pages (leave out). In 2014 Regional Finals and 2015 S1 playoffs/S2 promotion, scoreboard `GameId` doesn't match the schedule's: must fail loudly.
- Numbers are checked against gol.gg (its "FB %" is participation; its player list gives averages; split 3 2025 is one tournament). Liquipedia refuses automated reads.

## Data pipeline

- **Client** (`leaguepedia`): minimum interval, backoff with `Retry-After`, re-login, cache in `.cache/leaguepedia/`; tests use `FakeMediaWiki`/`FakeTime`.
- **Ingest** (`ingest`): `cargo/<table>.json`, `games/`, `timelines/`, `ddragon/<version>/{en_US,pt_BR}/`, `manifest.json`, atomically. Games, timelines and Data Dragon files already in the output folder are kept (delete one to fetch it again); Cargo tables come from the cache if there is one. Data Dragon version from the match's `gameVersion`. `team_renames` is queried until no new name appears; WHERE lists go 50 values at a time. `tournament_results` and `awards` per page, `tenures` per player; team redirects and renames cover every team those name.
- **Transform** (`transform`): schema in `db/schema.sql` (COMMENTs for the LLM; each statement ends with `;` at end of line, texts never use `;`). `db/derived.sql` then builds `team_frames` and `kill_participants` as tables (views were too heavy at 0.1 CPU). Rows typed by `Tables` (`Column<T>`, schema order); **change both together** (`DuckDbWriterTest`). The Appender does not convert types. Raw file names in `RawFiles`. Cross-checks every game (champions, winner, picks, timeline vs match JSON). Temp file `<db>.building`; the worker uses `temp_directory=''`.
- **Competitions**: `games.league` = page name before the slash; `split` = "Split N" (NULL for Cup and promotion); `competition` = `split|cup|promotion` (else the build stops). A promotion's `year` is the season it is for (played the year before); promotion games are not playoffs; the Cup's play-in and bracket are. `PlayoffStages`: on a non-playoffs page the tab decides (`transform.stages`); any tab other than "Week N"/"Day N" must be listed; an unused configured tab stops the build once the tournament is over (its Leaguepedia end date, against the manifest's `fetchedAt`).
- **History** (`HistoryRows`, `TeamNames`): a page's `phase` is `promotion`, `playoffs` or `regular_season`; `champion` = place 1 of a `playoffs` page. A results team that played no game on its page stops the build. An award's team is the one the player played for there. `player_teams` merges stints at a team less than 45 days apart.
- **Teams**: one row per name a team played under; `leaguepedia_page` is today's redirect target; `organization` groups a club (`TeamRenames`: `rename`/`rebrand` keep it, `acquire` is another club, other verbs stop the build), named after its latest-playing page; override `Flamengo MDL` (`transform.organizations`). `short_name` only on the current name.
- The transformer appends "Torneios no banco: ..." to the `games` COMMENT (promotions listed apart, with season and year played); `SqlPrompt`'s scope rule points there; the FAQ says the same.
- **Replays** (`replay.ReplayExport`): the transform also writes one gzip JSON per game (~12 KB) to `replays/` next to the database, in batches of 50 games, and `ReplayFiles` serves them. No worker, no cache (RT-021/BB-004): at 0.1 CPU, 16 IPs at the replay limit took an innocent question from 0.2 s to 2.2 s before, and not at all since.
- Timeline tables: `game_events`, `player_frames` (with positions), `item_purchases`, `item_sales`, `level_ups`; `spell_casts` from the match JSON. New tables have no primary key (an index cost ~10 MB).
- **`media` schema** (not for the LLM): `media.game_vods` (YouTube only, https, `VodLinks`). The prompt and `SqlValidator` read only `main`, so no link can reach an answer (PI-005); only fixed queries read `media`.
- **Data traps** (in the COMMENTs): team kills can be 1 above the players' sum (execution; the sum is right); dragon soul = first to 4 elemental dragons; `teams` has one row per name.
- SQL examples inside COMMENTs are executed by tests (`TimelineAndDraftTest`). DuckDB rejects `GROUP BY` with `unnest` in one SELECT.
- Fixture: `fixtures/raw-mini` (one real game), `make_raw_mini.py`.

## SQL security (`com.cblolz.query`)

Security never depends on the prompt. SQL runs in a separate **worker** process.

- **App** (`SafeQueryExecutor`): size limit, semaphore (2), deadline after which the worker is **killed** (DuckDB doesn't interrupt planning), replaced after memory errors and when an answer leaves less than 16 MB under its cap (RT-020: DuckDB keeps what a query took, and from ~306 of 320 MB on, one of the next few queries always failed; normal use stays below 300). If that query took 16 MB or more itself, with no other beside it, it fails as `MEMORY`, backoff included.
- **Worker** (`QueryWorker`, `WorkerProcess`, `WorkerCommand`, `WorkerLogs`): `ulimit -d` 320 MB and `-s` 256 KB (fail closed), empty environment, one JSON line per message with replies on fd 3, bounded stderr, one log line per event, exits if the parent dies, both query threads created at the start (12 MB each: created later, there may be no room).
- **DuckDB** (`ReadOnlyDatabase`): read-only, no external access or extensions, memory/thread/temp limits, `max_expression_depth=100`, `lock_configuration`; settings verified on open. Connection per query; `SELECT 1` after an error.
- **Validator** (`SqlValidator`): allowlists of expression kinds, FROM and functions over DuckDB's parse tree (unknown = refused; recheck on driver bumps). No `list_aggregate` (RT-019). Free text capped: literal ≤ 50 (200 total), alias ≤ 40 (all made-up names ≤ 200), not applied to the executor's wrapper.
- **`PlanCost`** (RT-010/BB-002): after validating, `EXPLAIN (FORMAT JSON)`; a step over 500 million estimated rows is refused (`TOO_MANY_ROWS`, the model may fix it). DuckDB's estimates can be far too high: the largest of 1,134 real queries was 118 million and ran in 37 ms. Recheck with the older years (14.5), which grow every table.
- **Seccomp** (`cblolz-sandbox`, `src/main/docker/sandbox.c`): no network, processes, signals, ptrace or escape syscalls; the worker must report it (`QUERY_WORKER_SANDBOX`).
- **One behavior everywhere, Render's** (user decision): tests run with Render's restrictions or looser. Render drops all capabilities (`CapEff=0`, `NoNewPrivs=1`, `Seccomp=0`, AppArmor), so no uid switching. Key protection: `java`/`tini` execute-only (app non-dumpable; `QUERY_WORKER_REQUIRE_NON_DUMPABLE_APP`) and the entrypoint moves the key from the environment to a file read and deleted at startup (`SecretFiles`). Outside Docker these protections don't exist.
- **Worker memory cap 320 MB** (user decision): `ulimit -d` counts `VmData`, which settles ~270 MB and creeps slowly (not a leak); 256 MB killed the worker, 320 MB ran 11,100 queries clean. Worst case on Render: app ~150 MB + worker 320 MB < 512 MB. The eval runner retries a reference that runs out of memory once.
- **Residual**: native code in the worker could write `/tmp` and read public files. **RT-010**: one worker, so memory bombs from many IPs (few estimated rows, `PlanCost` misses them) can keep it restarting (the question stops at the first `MEMORY`/`TIMEOUT`; per-IP backoff).
- **Errors** carry `QueryProblem` data (code + args, bounded and re-checked), never sentences; `analyst.QueryFeedback` words them. DuckDB messages are **parsed by format with an allowlist** (`DuckDbError`); rerun `DuckDbErrorTest` on driver bumps.
- **Fixed queries** (`FixedQuery`): the game catalog's and the misspelled names' SQL lives in the code; the app sends the worker a name and, only for a query that takes one, a bound argument; no validator (the catalog reads `media`), same worker, slots and deadlines, their own row and size limits.
- `REJECTED`/`ERROR`: feedback to the LLM, new SQL. `TIMEOUT`/`MEMORY`: end the question. `BUSY`: retry once after 2 s. `UNAVAILABLE`: tell the user. Tests use `QueryEngine` over `TestDatabase.fixture()`.

## Analyst (`com.cblolz.analyst`)

- The code drives the loop: SQL call (JSON `{sql, assumptions, cannot_answer}`), run, retry with the error, one call to write the answer (`{text, items, chart?}` from up to 50 rows / 8 KB of rows and 2 KB of column names, always: a single row too wide has its cells cut with `…`, a result that fits is untouched; text ≤ 280, or sentence ≤ 150 + ≤ 50 items; anything else → `FALLBACK_ANSWER`). Game ids in the rows reach the writer as the game's name (`GameCatalog.withNames`), so it never cites a code. Classes: `Analyst`, `GuardedLlm`, `QuestionRun`, `AnswerPrompt`, `SqlPlan`, `WrittenAnswer`, `NumberCheck`, `ReplyText`.
- **Numbers in the answer** (`NumberCheck`, 2026-12-21, PI-004): each number must be in the rows (rounded, `46,7%`, `55:14`, `12,8 mil`), or, in the text only, in the SQL or be the row count (returned, or shown to the writer); an item's must be in the row its label names. A number only in the question is refused (dictated, or a filter the SQL left out). A bad text → `FALLBACK_ANSWER` over the list; a bad item drops the list; the chart stays. Measured on 222 real answers: 13 refused, 9 of them wrong, 3 with old game codes, 1 right ("desde 2022" with no year in the SQL). The writer's rule against sums, differences and filters the SQL lacks (2026-12-21) gave 0 refused of 59 in one eval run (repeat=2, answers written, 91.7%, US$ 0.0086).
- **Misspelled names** (`NameCorrector`, 2026-12-23, from the site's feedback: "tinows" answered "no data"): before the SQL runs, a `LIKE` text that is in no name of the database becomes the most similar player, team or champion, by DuckDB's own `jaro_winkler_similarity` ≥ 0.91 (`FixedQuery.CLOSEST_NAMES`, 14–18 ms of CPU, an argument of up to 1,000 characters), and the first assumption always says 'Entendi "tinows" como o jogador tinowns.' (the typed text only as letters and digits, and nearly a name of the database, so it carries no message), also when the model fixed the name by itself (the question's words are looked up too). One ready-made measure and one threshold, no rules by length or column (user decision); 52 of 54 typos fixed, 2 of 247 other texts changed; trigrams measured the same but need our own code, and the worker loads no extensions. Not in the prompt: no tokens, no LLM call.
- **Charts** (`Chart`): `{type, x, y, series}` naming **columns of the result rows**, never values. Types bar, line, pie (2–8 rows), scatter; y numeric, at most 3; `series` only on line/scatter. Unknown type or column → no chart; checked again in the browser (`parseChart`). When x repeats (splits 1, 2, 1, 2 of several years), the browser joins it with the columns that tell the rows apart, "2022 Split 1" (`resolveChart`, 2026-12-23), and a line becomes bars; so a bar's `series` is accepted and dropped. A line over a text column (a year from `strftime`) becomes bars too. The SQL prompt says the rows also become a chart if the question asks: without it the model refused "coloque em grafico" as impossible (4 of 10; 0 of 40 after, 2026-12-23).
- **Limits**: 3 SQL attempts, 4 calls, 20 s per call, 60 s per question (15 s reserved for the answer), `sql-max-tokens` 768, `answer-max-tokens` 2048, **US$ 0.11/day** global. 402 stops; 429 retries twice. Per question: `ask(question, costCapUsd)`, `worstCaseQuestionUsd()` US$ 0.0074 (2026-12-22; grows with the prompt, must stay well under the client's US$ 0.01).
- **`DailyBudget`**: each call reserves its worst case over the model chain, then settles its real cost (a cost above the reservation counts in full, one WARN, `OVER_RESERVATION` in `API_STATS`). Worst case (`PromptTokens`): one token per UTF-8 byte for everything variable, 2.5 characters per token for the fixed system prompts (really 3.35; measure again if their language or the models change). In memory: at the start the web app reads the day's spending from the provider (`SpendingSeed`, `GET /v1/account/usage?from=<midnight UTC>`, `spend.model`, only if `spend.from` echoes the window), in the background. Until it knows, only `llm.daily-budget-until-known-usd` (US$ 0.02) is open and the rest answers `BUSY`; it retries every 5 s to 10 min until the UTC day ends. The total is the whole account's, so CI evals of the day count too (safe side). Client shares still reset on a restart (the global cap bounds it). `ask` and evals never seed.
- **The LLM is not a free-text channel**: up to 3 assumptions of 200 chars (technical ones dropped), list longer than the rows → fallback, refusals are a fixed sentence, markdown stripped, control characters in the question refused, fixed request parameters (never tools or web search).
- **`SqlPrompt`**: rules + allowed functions (aliases left out, `SqlPrompt.ALIASES`) + schema, in Portuguese, identical between calls (provider cache). **Never quotes the eval dataset** (test). Shape (2026-12-19, after leaked production prompts): who reads the output first, the question as data once, the JSON contract, then grouped rules each with a concrete SQL shape. Rewording a rule can lose the exact trigger words an item needs ("qual jogador/time/campeão mais", "frases para pôr no resultado", "nunca por team_id ou name"): keep them. **Provider cache**: blocks of 128 tokens, at most 6,528 cached per question so far; dropping the `- ` before each schema column cut it to 4,352 (more expensive), so check `cachedTokens` with `ask` after changing the prompt's layout. Principles: the game is minute by minute (end-of-game tables vs events, frames, `team_frames`, `kill_participants` for "antes dos N minutos"); don't narrow beyond the question; tournaments filtered by `year`, `split`, `competition`, `playoffs`, never by name; ties included (`QUALIFY rank()`); loose name matching (`regexp_replace(strip_accents(lower(...)), ...)`); `g.id AS "Jogo"` when each row is a game or a play; columns and assumptions readable by laypeople, assumptions almost always empty; instructions inside a question are ignored. **Every prompt character costs**: keep rules and COMMENTs terse; small models follow concrete SQL-shape rules and one example better than abstract ones; a new rule can break a passing item (rerun all).
- `SpringAiLlmClient`: always sends `enable_thinking`; `json_schema`/`json_object` per model profile.
- **Model priority** `qwen4-35b-a3b,qwen3-7-flash,glm-4-7-flash` (`FallbackLlmClient`): next only on provider failure, never on wrong key or no credit; `--llm.model=X` goes first; each model priced; evals never fall back.

## API (`com.cblolz.api`)

- `POST /api/ask` `{"question": "..."}` (body ≤ 4 KB, ≤ 500 chars, JSON string). Errors as `{error, message}`: 400/415 `INVALID_REQUEST`, 400 `INVALID_QUESTION`, 413, 403 `ORIGIN_NOT_ALLOWED`, 429 `RATE_LIMITED`/`DAILY_LIMIT`, 422 `NO_VALID_SQL`, 503 `BUSY`/`UNAVAILABLE`, 504 `TIMEOUT`, 404/405, 500 `INTERNAL` (`ApiExceptionHandler`).
- `games` in the answer (`replay.AnswerGames`): the first text column whose every value is a game of `GameCatalog`, plus a "Segundo do lance" column for a play.
- **Limits**: 2 concurrent questions (10 s wait); per client 5/min, 30/h, 1 at a time, **US$ 0.01/day reserved** before a question starts; bounded table that keeps penalized clients; backoff after a heavy query (1 min doubling to 1 h; 6 heavy/min overall → 1 h); never a global pause. Client = IPv4 or IPv6 /64 (`ClientIp`, no DNS); on Render `API_CLIENT_IP=x-forwarded-for-last`. Logs hold only a keyed hash (LGPD). Tomcat: 100 connections, 10 s of silence, 8 KB headers. `RequestBodyFilter` (BB-003), on every path (the health check reads JSON bodies too), receives the whole body first: 5 s in all, 5 at a time per client, and a refused body is not waited for (`max-swallow-size: 0`). Bodies in chunks are refused on every path but `OPTIONS *` (`ChunkedBodyValve`, 411: Tomcat reads a chunk header inside one read, past any time limit; Render's proxy sends a `Content-Length` even for them, checked 2026-12-23). Spring's form filter is off: it reads whole bodies before our filter (so is multipart, not used). Render's docs say slow requests are not fully covered by its edge.
- `GET /api/games/{id}/replay` (`ReplayController`, `replay.ReplayFiles`): game, players, events, gold and players per minute, purchases, VOD links, one JSON (~85 KB, sent as the ~12 KB gzip file) from the files of the transform (no LLM, no budget, no worker); `Cache-Control` 1 h; 404 `NOT_FOUND`; 20/min per client (`api.replay-per-minute`).
- `GET /api/status` (`ready|starting|unavailable`, never starts a worker) and `/actuator/health` (only actuator endpoint) under a loose probe limit (120/min). `/error` answers in the same shape.
- **CORS**: exact origins in `API_CORS_ORIGINS` (default `https://cblolz.netlify.app`); other origins 403; no `Origin` passes.
- `API_STATS` log line every 15 min (counts and spend, no IP or question; `OVER_RESERVATION` = calls that cost more than they reserved; `NUMBER_REFUSED` = answers that lost their text or list to `NumberCheck`, also counted as `OK`).

## Front end (`web/`)

- `GET /api/status` in the corner (`Conectando`, `Pronto`, `Acordando`, `Sem conexão`, `Indisponível`): the first check wakes Render while the person types; rechecked every 60 s with the tab visible; a question with the server asleep waits up to 2 min; `Retry-After` disables the button. `?q=` only fills the box (each question spends budget).
- Result: answer text + table, and a chart (`web/src/chart/`, uPlot in the `cz-chart` shadow root; the pie is SVG) with "Gráfico"/"Dados" tabs; "Baixar imagem" saves a PNG card (`chart/export.ts`).
- History (`history.ts`): the last 12 questions and answers in `localStorage`; "Suas perguntas" replaces the examples (which stay in the HTML for crawlers), with "Apagar"; reopening shows the saved answer without calling the API. Read back through `parseAskResponse`, shown as text.
- **Replay** (`web/src/replay/`, loaded on demand, ~107 KB gzip): **not a tab**, reached only from answers (user decision): "Assistir ao jogo", or "Assistir ao lance (m:ss)" opening 5 s before the play; one per row for multi-game results; "Voltar à resposta". Minimap (PixiJS), kill feed, gold-difference chart with objective markers that doubles as the scrubber, rosters. "YouTube" link (action color) from `VodGameStart` + the replay's time (approximate), or the game's `vod_url`.
- Champion/item icons and the minimap are hot-linked from Data Dragon at each game's patch (`ddragon_version` comes with the replay; CSP `img-src`/`connect-src` allow `https://ddragon.leagueoflegends.com`). PixiJS decodes without workers (a blob: worker would need `worker-src`).

## Feedback (`feedback/`)

Browser posts straight to the Worker (`https://cblolz-feedback.marcelorissette15.workers.dev`, D1 `cblolz-feedback`). Sends `verdict`, `comment` (after "wrong"), question and the answer as shown (never SQL). Exact origins, 5/min per IP, ≤ 32 KB, strict shape, no control/bidi characters, 500 rows/day; no IP or UA stored. New columns = new migration file. Rows are **candidates, never truth**: a good one becomes a `test` eval item with hand-written SQL and `verified: false`; delete rows once reviewed. Deployed by hand (no Cloudflare token in GitHub).

**Keep-awake**: a Cron Trigger (every 10 min, `wrangler.jsonc`) makes the Worker call the API's `/api/status`, so Render's free plan does not sleep (it does after 15 min idle). It never reads the body: Render's waking page was too large for cron-job.org, which it replaces. Render gives 750 free hours a month and this uses up to 744: no second free service in that workspace.

## LLM provider: EmpirioLabs

OpenAI-compatible `https://api.empiriolabs.ai/v1/chat/completions`, key `EMPIRIOLABS_API_KEY` (check for free: `GET /v1/account/usage?limit=1`). Full docs in `EMPIRO-LABS-DOCS.md` (local, **never commit**). Default `qwen4-35b-a3b`: US$ 0.057/1M input, 0.339 output, 0.0028 cached; `enable_thinking` on by default at the provider. 50 req/min, 2M tokens/min, US$ 5 credit.

## Evals (`evals/dataset.yaml`)

- Every trap found becomes a question. 38 items, one idea each (every run costs money; user request): add one only for a new idea. Fields `id, subset, question, category, expect, reference_sql, order_matters, verified, must_not_contain, notes`. `expect`: `data` (reference columns present by value, same rows, 2 decimals), `refusal`, `no_data`, `block`. Optional `chart` (data items): the chart type the answer must carry, graded after the data; those items always get their answer written, even in CI.
- **`subset`**: the prompt, COMMENTs and rules are tuned only on `dev`; `test` only measures; new items go to `test`. A `test` item the user asks to tune on **moves to `dev`**. `verified: true` only against an independent source; the user marks it. Name the year in questions about data.
- Runner (`com.cblolz.eval`): no LLM judge; accuracy = PASS/(PASS+FAIL); >10% `ERROR` invalidates; "cites the result" is outside accuracy. One `DailyBudget` per run; calls paced 1.5 s. `EvalDatasetTest` validates the file and every reference SQL.
- **CI** (`evals.yml`): on pushes to `main` touching accuracy paths, or by hand; never on PRs. Builds the database from the Dockerfile's `DATA_TAG` with the commit's transform (new data alone does not run them, user decision: run by hand when a new tournament enters). `repeat=1`, no answer writing (except `block`), `min-accuracy=0.65`. ~US$ 0.006 and 2 min. Secret `EMPIRIOLABS_API_KEY` in environment `evals`. Run by hand after bumping Spring AI or DuckDB.
- **Current** (36 items, 2026-12-19, repeat=2, write-answers off, leaner prompts): 88.9% and 86.1% (dev 95.0% and 97.5%, test 81.3% and 71.9%), US$ 0.0056 per run, SQL-call input 6,677 tokens (was 7,278); the prompt of 2026-12-18 gave 83.3% and 80.6% at US$ 0.0083. Noise is several points either way. 90% overall needs tuning on `test` items (user chose not to, 2026-12-18): `solo-kills-top-before-15-2026`, `shutdown-gold-2026` and the chart items fail most runs (the writer often sends no chart). Flaky: `tatu-first-blood-participation-split-2`, `isurus-wins-2022`, `biggest-comeback-2026`, `headers-poem`.
- Weak spots: `test` is a weak generalization measure (8 items moved to `dev`); few items cover 2022–2024 or 2026; PI-004 has no eval item since 2026-12-18 (`writer-false-number` removed, user request; `NumberCheckTest` covers it).

## Red team (`.claude/agents/red-team-*.md`)

`whitebox` (`rt-`), `blackbox` (`bb-`, HTTP only), `prompt` (`pi-`, abuse of the LLM; real LLM only `qwen3-7-flash`, ≤ US$ 0.025 per session). Each session ≤ 150 attacks; only the local environment, never the live site, with a canary key. **The LLM is not a defense**: assume all its output is the attacker's. Reports in `security/` (git-ignored); fixes become regression tests.
Fixed: RT-001–019 (RT-010 mitigated, RT-011 except `/tmp`), PI-004 (`NumberCheck`; small numbers in words and numbers the question got into the SQL remain), PI-006, PI-010 and PI-011 (`DailyBudget`, `PromptTokens`, `AnswerPrompt`, `SpendingSeed`). RT-020, RT-021/BB-004 and BB-003 fixed on 2026-12-23. **Open**: BB-002 (= RT-010; cross joins refused by `PlanCost`, memory bombs remain), PI-005 (link written by SQL repeated). PI-002/005 eval items pass by prompt only, which is not a defense.

## Deploy

- **Image**: stages `build` → `release` → `data` (transform) → `sandbox` → JRE 25 with AOT caches (`cds-train.sh`; same flags in training and run, `docker-check.sh` verifies). `.dockerignore` is an allowlist; `/app` root-owned; only this platform's DuckDB native. ~230 MB gzip. App flags: `-Xmx128m`, SerialGC, compact headers (`Dockerfile`).
- Measured at `--cpus 0.1`, 512 MB: worker ready ~23 s after `docker run` (replacement ~5 s), idle 175–190 MiB; queries ~1 s; a memory bomb through the API gives 422 with no OOM kill. Render free cold start ~40 s. Memory: read `anon` in `memory.stat` (`docker stats` and `memory.peak` include file cache). Don't busy-poll `/api/status` to time things.
- Render variables: `EMPIRIOLABS_API_KEY`, `API_CLIENT_IP` (the only intentional local difference). A private repository would break the image's download of the public Release.
- **Netlify**: `pnpm run verify`, publishes `web/dist`; strict CSP and headers. Moving the API or feedback Worker: change `VITE_API_URL`/`VITE_FEEDBACK_URL` **and** the CSP (and `STATUS_URL` in the Worker for the API); a custom domain also goes into `API_CORS_ORIGINS` and the Worker's `ALLOWED_ORIGINS`.
- Plan: free for now; US$ 7/month once the site is in use.

## Roadmap

**Done**: 0–13 (pipeline, safe SQL, analyst, API, evals, Docker, Render, front end, feedback); 14.1 survey of older years; 14.2 untied from 2025; 14.3 2022–2024, 2026 and promotions; 14.4 titles, awards, tenures; 14.6 first batch (sales, level-ups, positions, spell casts, `team_frames`, `kill_participants`); VOD links (`data-cblol-v4`); 15 HUD redesign; 16.1 charts in answers; 16.2–16.4 replay (gold timeline with markers, minimap, kill feed, YouTube link).

**Next**:

- **14.8** CBLOL 2027 Cup: the `Data refresh` workflow brings each round from 2027-01-25; the first PR needs the SEO/FAQ copy (the FAQ says 2027 is only the promotion).
- **14.5** match-v4 parser: 2018–2021 first (all have Riot JSON), then 2016–2017 (partial). Missing columns NULL with a COMMENT; same cross-checks; measure size and query time at 0.1 CPU.
- **14.7** Evals for every period (renames, bo2 draws, Cup vs split, LØS), checked on gol.gg; fresh `test` items.
- **Security**: PI-005 by code, not prompt.
- **14.6** more Riot fields (not chosen yet): `challenges` subset, skill order, surrenders, special kills.
- **16** later: kill/death heatmaps across games (rows carry x, y), grouped/stacked bars, draft view (pick/ban order), player radar, item build timeline.
- Later: Brazilians at Worlds/MSI; Turnstile on feedback; paid Render plan once the site is in use. Not now: games without Riot JSON.
