# cblolz

**Ask about Brazilian League of Legends in plain Portuguese. Get an answer, a chart and a replay of the game.**

### [Try it: cblolz.netlify.app](https://cblolz.netlify.app/)

![Two questions asked on the site: titles per team since 2022, answered with a bar chart, and the longest game, whose replay plays on a map with the gold lead below](docs/demo.gif)

An LLM turns the question into SQL. The app checks it, runs it on a read-only DuckDB inside an isolated process and has the answer written from the rows. It covers 2,075 CBLOL games, down to the second of each kill and purchase, on a free server with 512 MB of RAM and a tenth of a CPU.

**Worth a look:**

- **The LLM is treated as an attacker.** Its SQL goes through allowlists and runs in a sandboxed process with no network, no API key and a hard memory limit. Three red-team agents attack it, and every hole fixed becomes a test. [Security notes](docs/SECURITY.md)
- **Accuracy is measured, with no LLM as the judge.** 38 questions, graded by comparing rows with a reference SQL: about 85% right today.
- **It costs about US$ 0.0001 per question**, under a daily cap reserved before each call.
- **It answers from inside the games**, not only from season totals: gold leads, item timings, where each player stood each minute.

Questions it answers:

- Qual foi o first blood mais rápido de 2026? (*fastest first blood of 2026*)
- Quem comprou o Gume do Infinito mais rápido em 2024? (*who bought Infinity Edge the fastest*)
- Qual a taxa de vitória de quem tinha 5 mil de ouro de vantagem aos 15 minutos em 2026? (*win rate with a 5k gold lead at 15 minutes*)

## How it works

```mermaid
flowchart LR
  User([Browser]) --> Web[Static site on Netlify]
  Web -->|POST /api/ask| API[Spring Boot API on Render]
  API -->|1. question + schema| LLM[LLM]
  LLM -->|SQL| API
  API -->|2. validate| Validator[SQL validator]
  Validator -->|3. run| Worker[Query worker process]
  Worker --> DB[(DuckDB read-only)]
  Worker -->|rows| API
  API -->|4. rows| LLM
  LLM -->|answer| API
  API -->|answer + data| Web
  Web -->|right or wrong| Feedback[Feedback Worker on Cloudflare]
  Feedback --> D1[(D1 SQLite)]
```

The database is built offline and ships inside the Docker image:

```mermaid
flowchart LR
  LP[Leaguepedia] --> Ingest[Ingest]
  Riot[Riot match and timeline JSON] --> Ingest
  Ingest --> Raw[(Raw snapshot)]
  Raw --> Transform[Transform and cross-check]
  Transform --> DB[(cblolz.duckdb)]
  Raw --> Release[GitHub Release]
  Release --> Image[Docker image]
  DB --> Image
```

**The data:** CBLOL 2018–2024, LTA South 2025, CBLOL 2026 (Cup, splits and playoffs) and the promotion series (for 2018 to 2020, 2026 and 2027), with titles and final placings, individual awards (some tournaments only) and each player's team history. A workflow looks for new games twice a week.

| Per game | What's stored |
| --- | --- |
| End of game | Team and player stats, items, runes, summoner spells, draft, casts of each ability and summoner spell |
| With the exact second | Kills, objectives, structures, item purchases and sales, level-ups |
| Each minute | Every player's gold, XP, CS, damage and map position; each team's gold lead |

Not stored: wards placed over time (Riot's timeline misses many of them) and games without Riot's data. Before 2022 there are no level-up times, ability casts or turret plates.

## Why it's built this way

| Decision | Why |
| --- | --- |
| **DuckDB, not Postgres** | The questions are analytical (sums, rankings, averages over timelines). An embedded columnar file needs no server and makes tests trivial. |
| **Per-minute tables built ahead** | Team gold leads and who took part in each kill are computed once, at build time. The model writes simpler SQL, and the worker doesn't redo the work in every query on 0.1 CPU. |
| **Database baked into the image** | No download on cold start, no credentials, and DuckDB can run with external access turned off. |
| **SQL runs in a separate process** | DuckDB's `memory_limit` doesn't cover every allocation and it can't interrupt query planning. Only an OS limit on another process protects the API, so a runaway query kills the worker, not the server. |
| **The LLM is treated as an attacker** | Security never depends on the prompt. SQL is parsed and checked against allowlists (tables, functions, expression types). The worker has 320 MB, no environment, no network, no new processes (seccomp) and can't read the API key. |
| **The code drives the loop, not the LLM** | At most 3 SQL attempts and 4 LLM calls per question, 60 s in total. Every call reserves its worst-case cost first, so the daily cap can't be overrun. |
| **Answers are JSON, not free text** | Text and list items are cut to fixed sizes in code, so the model can't be turned into a general chatbot through the answer. |
| **Raw sources kept, database rebuilt** | Leaguepedia is cross-checked against Riot's JSON game by game, and any mismatch stops the build. Totals were also checked against gol.gg for every 2025 tournament. |
| **Evals with no LLM judge** | Each answer's rows are compared with a reference SQL. Prompt tuning only looks at the `dev` split; `test` only measures. |
| **Static site on Netlify** | The Vue page is written into the HTML at build time; the chart and replay code load only when needed. Browsing costs nothing on Render's 0.1 CPU. |
| **Replays are files, not queries** | Each game is one ~12 KB gzip file made at build time, so watching replays never slows down questions. |
| **Feedback goes to a Cloudflare Worker** | Visitors' "right / wrong" votes become candidate eval questions. They're written to D1, so the API keeps no writable database and Render does no extra work. |

## By the numbers

**Accuracy today:** 84–86% with the default model (38 questions, the last two full runs on the current data). The prompt is tuned only on the `dev` questions, 86–95% right; the held-out `test` ones are at 74–82%. Runs vary by several points.

**Model choice** (an earlier comparison: 25 questions × 2 runs on the 2025 data alone, thinking off):

| Model | Accuracy | US$ / question | p95 latency |
| --- | --- | --- | --- |
| `qwen4-35b-a3b` (default) | 82% | 0.0001 | 4.6 s |
| `qwen3-6-35b-a3b` | 82% | 0.0004 | 6.7 s |
| `gemma-4-26b-a4b` | 80% | 0.0002 | 3.5 s |
| `qwen3-7-flash` | 76% | 0.0001 | 8.3 s |

With 25 questions, runs vary by about ±5 points, so the top three were a tie; the default won on price. If a model is down, the API falls back to the next one in the list. CI reruns the evals whenever prompt, schema or data code changes, and fails below 65%.

**Running on Render's free plan** (512 MB RAM, 0.1 CPU), measured with the same limits locally:

| | |
| --- | --- |
| Ready after `docker run` | 25–28 s (AOT cache, Serial GC, 128 MB heap) |
| Query worker replacement | ~5 s |
| A question, without the LLM's time | ~0.4 s |
| Cold start after sleeping, on Render | ~40 s |
| Idle memory | ~175–190 MiB |
| Memory-bomb query through the API | refused; peaks ~270 MiB, no OOM kill |
| Image | ~239 MB compressed; database 74 MB and replays 24 MB for 2,075 games |

**Cost guardrails:** US$ 0.11 per day in total, US$ 0.01 per client per day, and 5 questions a minute per IP. The prompt, which carries the whole schema, is mostly served from the provider's cache after the first question.

**Security:** three red-team agents attack a local copy of the production container: white-box (reads the code), black-box (HTTP only) and prompt injection. Every fixed hole becomes a regression test. The controls, the limits and what is still not covered are in [docs/SECURITY.md](docs/SECURITY.md).

## Run it

Needs Java 25 and Node 26 (`mise install` in `api/` and `web/`) and pnpm (`mise use -g pnpm@12.28.0`).

```bash
# 1. API (from api/)
scripts/fetch-data.sh                          # raw match data from the Release
./mvnw spring-boot:run -Dspring-boot.run.profiles=transform   # build the database (~40 s)
echo 'LLM_API_KEY=your-key' > .env
./mvnw spring-boot:run                         # http://localhost:8080

# 2. Site (from web/, another terminal)
pnpm install && pnpm dev                       # http://localhost:5173

# 3. Optional: feedback Worker (from feedback/, another terminal)
pnpm install && pnpm dev                       # localhost:8787; the site proxies /feedback
```

Ask without the site:

```bash
curl localhost:8080/api/ask -H 'Content-Type: application/json' \
  -d '{"question":"Qual foi o first blood mais rápido de 2026?"}'
```

## Test it

| What | Command | Cost |
| --- | --- | --- |
| Backend: format, lint, tests, coverage | `cd api && ./mvnw verify` | free |
| Front end: Prettier, tsc, Vitest, build | `cd web && pnpm run verify` | free |
| Feedback Worker: Prettier, tsc, Vitest, bundle | `cd feedback && pnpm run verify` | free |
| End to end, no LLM key | see below | free |
| Docker image and sandbox | `scripts/docker-check.sh cblolz:dev` | free |
| Answer accuracy (evals) | `./mvnw spring-boot:run -Dspring-boot.run.profiles=eval` | paid, ≤ US$ 0.10 |

**End to end for free:** a fake LLM returns your question as the SQL, so you type SQL in the box.

```bash
# from api/
python3 -I scripts/fake-llm.py 18089 &
./mvnw -q package -DskipTests
LLM_BASE_URL=http://localhost:18089 LLM_API_KEY=x java -jar target/cblolz-*.jar
```

**Docker image** (from `api/`, after the two data steps above):

```bash
scripts/package-data.sh
docker build -t cblolz:dev --build-context release=dist .
scripts/docker-check.sh cblolz:dev
```

Tests never touch the network: Leaguepedia and the LLM are faked with fixtures.

## Repository

| Path | What |
| --- | --- |
| [`api/`](api/) | Java 25 + Spring Boot: ingestion, transform, query worker, API, evals, Dockerfile |
| [`web/`](web/) | Vue 3 + TypeScript site: Chart.js for the charts, PixiJS for the replay's map |
| [`feedback/`](feedback/) | Cloudflare Worker + D1 that stores right/wrong votes on answers |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Sandbox, API limits and what gets logged |
| [`CLAUDE.md`](CLAUDE.md) | Full design notes, decisions and every command |

## License and credits

Code under [MIT](LICENSE). Data derived from [Leaguepedia](https://lol.fandom.com) under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/); champion and item names from Riot's Data Dragon. The game icons in `web/src/replay/icons/` are Riot Games' art, outside the MIT license.

cblolz isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
