# cblolz

[![Netlify Status](https://api.netlify.com/api/v1/badges/429a040a-2fee-4174-b945-d2a1530e2fae/deploy-status)](https://app.netlify.com/projects/cblolz/deploys)

**A pocket CBLOL analyst.** Ask in Portuguese, get a short answer, the assumptions behind it and the data.

> **"Quem teve mais first bloods no split 2 de 2025?"**
> Disamis, com 7 first bloods em 27 jogos.

An LLM turns the question into SQL; the app validates it and runs it on a read-only DuckDB database inside an isolated worker. The SQL never leaves the server.

**Data today:** LTA South 2025 (194 games). **Next:** every CBLOL from 2016 on, plus titles, standings and awards ([roadmap](CLAUDE.md#roadmap)).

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

## Why it's built this way

| Decision | Why |
| --- | --- |
| **DuckDB, not Postgres** | The questions are analytical (sums, rankings, averages over timelines). An embedded columnar file needs no server and makes tests trivial. |
| **Database baked into the image** | No download on cold start, no credentials, and DuckDB can run with external access turned off. |
| **SQL runs in a separate process** | DuckDB's `memory_limit` doesn't cover every allocation and it can't interrupt query planning. Only an OS limit on another process protects the API, so a runaway query kills the worker, not the server. |
| **The LLM is treated as an attacker** | Security never depends on the prompt. SQL is parsed and checked against allowlists (tables, functions, expression types). The worker has 256 MB, no environment, no network, no new processes (seccomp) and can't read the API key. |
| **The code drives the loop, not the LLM** | At most 3 SQL attempts and 4 LLM calls per question, 60 s in total. Every call reserves its worst-case cost first, so the daily cap can't be overrun. |
| **Answers are JSON, not free text** | Text and list items are cut to fixed sizes in code, so the model can't be turned into a general chatbot through the answer. |
| **Raw sources kept, database rebuilt** | Leaguepedia is cross-checked against Riot's JSON game by game, and any mismatch stops the build. Totals were also checked against gol.gg for every 2025 tournament. |
| **Evals with no LLM judge** | Each answer's rows are compared with a reference SQL. Prompt tuning only looks at the `dev` split; `test` only measures. |
| **Static site on Netlify** | Plain TypeScript, ~12 KB of JS, no framework. Browsing costs nothing on Render's 0.1 CPU. |
| **Feedback goes to a Cloudflare Worker** | Visitors' "right / wrong" votes become candidate eval questions. They're written to D1, so the API keeps no writable database and Render does no extra work. |

## By the numbers

**Model choice** (25 eval questions × 2 runs, thinking off):

| Model | Accuracy | US$ / question | p95 latency |
| --- | --- | --- | --- |
| `qwen4-35b-a3b` (default) | 82% | 0.0001 | 4.6 s |
| `qwen3-6-35b-a3b` | 82% | 0.0004 | 6.7 s |
| `gemma-4-26b-a4b` | 80% | 0.0002 | 3.5 s |
| `qwen3-7-flash` | 76% | 0.0001 | 8.3 s |

With 25 questions, runs vary by about ±5 points, so the top three are a tie; the default won on price. If a model is down, the API falls back to the next one in the list. CI reruns the evals whenever prompt, schema or data code changes, and fails below 65%.

**Running on Render's free plan** (512 MB RAM, 0.1 CPU), measured with the same limits locally:

| | |
| --- | --- |
| App ready | ~14 s (AOT cache, Serial GC, 128 MB heap) |
| Query worker start or replacement | ~5 s |
| Cold start after sleeping | ~40 s |
| Idle memory | ~157 MiB; peak on Render ~41% of 512 MB |
| Memory-bomb query through the API | peaks ~350 MB, no OOM kill |
| Image | ~177 MB compressed; database ~15 MB for 194 games |

**Cost guardrails:** US$ 0.11 per day in total, US$ 0.01 per client per day, and 5 questions a minute per IP. The ~6,300-token prompt is almost entirely cached after the first question.

**Security:** three red-team agents attack a local copy of the production container: white-box (reads the code), black-box (HTTP only) and prompt injection. Of the 19 white-box findings, 18 are fixed (one partly: the worker can still write to `/tmp`). The last, heavy queries from many IPs slowing everyone down, is mitigated with per-IP backoff. A few smaller black-box and prompt findings are still open (listed there). Every fixed hole becomes a regression test, and the prompt-injection attempts also became eval questions. Details in [docs/SECURITY.md](docs/SECURITY.md).

## Run it

Needs Java 25 and Node 26 (`mise install` in `api/` and `web/`) and pnpm (`mise use -g pnpm@12.28.0`).

```bash
# 1. API (from api/)
scripts/fetch-data.sh data-lta-south-2025-v2   # database from the Release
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
  -d '{"question":"Quem teve mais first bloods no split 2 de 2025?"}'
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

**Docker image** (from `api/`, after fetching the data):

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
| [`web/`](web/) | Vite + TypeScript site, no framework |
| [`feedback/`](feedback/) | Cloudflare Worker + D1 that stores right/wrong votes on answers |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Sandbox, API limits and what gets logged |
| [`CLAUDE.md`](CLAUDE.md) | Full design notes, decisions and every command |

## License and credits

Code under [MIT](LICENSE). Data derived from [Leaguepedia](https://lol.fandom.com) under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/); champion and item names from Riot's Data Dragon.

cblolz isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
