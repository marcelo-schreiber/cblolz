# cblolz

A site that answers questions about CBLOL, the Brazilian League of Legends league. Ask in Portuguese and it writes a short answer with the data behind it: a chart when there is something to compare, a replay when the answer is about one game.

**[cblolz.netlify.app](https://cblolz.netlify.app/)**

![Two questions asked on the site: titles per team since 2022, answered with a bar chart, and the longest game, whose replay plays on a map with the gold lead below](docs/demo.gif)

An LLM writes SQL for each question, and the SQL runs on a read-only DuckDB file with 2,075 games. The data goes inside the games: who killed whom and at what second, when each item was bought, where all ten players stood every minute. So it can answer questions like these:

- Qual foi o first blood mais rápido de 2026? (*What was the fastest first blood of 2026?*)
- Quem comprou o Gume do Infinito mais rápido em 2024? (*Who bought Infinity Edge the fastest in 2024?*)
- Qual a taxa de vitória de quem tinha 5 mil de ouro de vantagem aos 15 minutos em 2026? (*How often did a team with a 5k gold lead at 15 minutes win in 2026?*)

It gets about 85% of its 38 eval questions right. A question costs about US$ 0.0001, and the API runs on Render's free plan, with 512 MB of RAM and a tenth of a CPU.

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

### The data

CBLOL 2018–2024, LTA South 2025, CBLOL 2026 (Cup, splits and playoffs) and the promotion series for 2018 to 2020, 2026 and 2027. There are also titles, final placings, each player's team history and, for some tournaments, individual awards. A workflow looks for new games twice a week.

| Per game | What's stored |
| --- | --- |
| End of game | Team and player stats, items, runes, summoner spells, draft, casts of each ability and summoner spell |
| With the exact second | Kills, objectives, structures, item purchases and sales, level-ups |
| Each minute | Every player's gold, XP, CS, damage and map position; each team's gold lead |

Wards placed over time are missing because Riot's timeline skips many of them. Games without Riot's data are left out, and before 2022 there are no level-up times, ability casts or turret plates.

## Design notes

### The SQL is untrusted

Anyone can type anything into the question box, so the model's SQL is handled as if a stranger had written it. A validator parses it and lets through only known tables, functions and expression types. It then runs in its own process, with 320 MB of memory, no network, no environment variables and no way to read the API key. Seccomp stops it from starting other processes.

The separate process is there because DuckDB's `memory_limit` doesn't cover every allocation and its query planning can't be interrupted. When a query runs away, the app kills that process and starts another in about 5 seconds, while the API stays up.

The written answer has a fixed JSON shape and size, and its numbers are checked against the rows and the query. A question can still get odd text into its own answer; that and the other known risks are in [docs/SECURITY.md](docs/SECURITY.md).

Three Claude Code agents attack a local copy of the production container: one reads the code, one only has HTTP and one tries prompt injection. Holes that get fixed get a regression test.

### Every question has a budget

The app runs the loop and calls the model at fixed points: at most 3 SQL attempts, 4 calls and 60 seconds per question. Before each call it reserves the most that call should cost. The limits are US$ 0.11 a day in total, and US$ 0.01 a day and 5 questions a minute per visitor.

### Most of the work happens at build time

A tenth of a CPU is too little to recompute much. Gold leads per minute and who took part in each kill are already tables, which also keeps the model's SQL simpler. Each replay is a file of about 12 KB that never touches the database. With all of it inside the image, a cold start downloads nothing and DuckDB runs with external access turned off.

The build compares Leaguepedia with Riot's JSON game by game and stops on any mismatch that isn't on a short list of explained ones. The 2025 totals were also checked against gol.gg.

DuckDB fits because the questions are sums, rankings and averages, and an embedded file needs no server.

### Votes become test cases

Visitors can mark an answer right or wrong. The vote goes to a Cloudflare Worker with its own D1 database, so the API needs no writable database. After a manual review, a useful one can become an eval question.

## Accuracy

Most eval questions have a reference SQL and pass when the rows match it. The others check that the app refuses what it should, or says it has no data. No LLM grades another. The last two full runs on the current data got 84% and 86%.

Only the `dev` questions are used to tune the prompt, and they score 86–95%. The `test` questions, which only measure, score 74–82%. Runs vary by several points. CI reruns the evals when the prompt, schema or data code changes, and fails below 65%.

The default model came from an earlier comparison, on 25 questions × 2 runs with only the 2025 data:

| Model | Accuracy | US$ / question | p95 latency |
| --- | --- | --- | --- |
| `qwen4-35b-a3b` (default) | 82% | 0.0001 | 4.6 s |
| `qwen3-6-35b-a3b` | 82% | 0.0004 | 6.7 s |
| `gemma-4-26b-a4b` | 80% | 0.0002 | 3.5 s |
| `qwen3-7-flash` | 76% | 0.0001 | 8.3 s |

The top three were a tie at that sample size, and the default was the cheapest of them. If it is down, the API moves to the next model on its list.

## On the free plan

Measured locally with Render's limits, except the cold start:

| What | Measured |
| --- | --- |
| Ready after `docker run` | 25–28 s |
| Cold start on Render | ~40 s |
| A question, without the LLM's time | ~0.4 s |
| Idle memory | ~175–190 MiB |
| A query built to exhaust memory | refused, with a peak of ~270 MiB |
| Image | ~239 MB compressed (database 74 MB, replays 24 MB) |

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

## Tests

The tests never touch the network: Leaguepedia and the LLM are faked with fixtures.

```bash
cd api && ./mvnw verify            # format, lint, tests, coverage
cd web && pnpm run verify          # Prettier, tsc, Vitest, build
cd feedback && pnpm run verify     # the same, and the Worker's bundle
```

The evals call the real LLM and stop at US$ 0.10 (from `api/`):

```bash
./mvnw spring-boot:run -Dspring-boot.run.profiles=eval
```

To try the whole app without an LLM key, use the fake LLM. It returns your question as the SQL, so you type SQL in the box (from `api/`):

```bash
python3 -I scripts/fake-llm.py 18089 &
./mvnw -q package -DskipTests
LLM_BASE_URL=http://localhost:18089 LLM_API_KEY=x java -jar target/cblolz-*.jar
```

To build the Docker image and check its sandbox (from `api/`, once the database is built):

```bash
scripts/package-data.sh
docker build -t cblolz:dev --build-context release=dist .
scripts/docker-check.sh cblolz:dev
```

## Repository

| Path | What |
| --- | --- |
| [`api/`](api/) | Java 25 and Spring Boot: ingestion, transform, query worker, API, evals, Dockerfile |
| [`web/`](web/) | Vue 3 and TypeScript, with Chart.js for the charts and PixiJS for the replay's map |
| [`feedback/`](feedback/) | Cloudflare Worker and D1 for the votes on answers |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Sandbox, API limits, what gets logged and known risks |
| [`CLAUDE.md`](CLAUDE.md) | Every design decision and command |

## License and credits

Code under [MIT](LICENSE). Data derived from [Leaguepedia](https://lol.fandom.com) under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/); champion and item names from Riot's Data Dragon. The game icons in `web/src/replay/icons/` are Riot Games' art, outside the MIT license.

cblolz isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
