# Gume

A site that answers questions about CBLOL, the Brazilian League of Legends league. Ask a question and it writes a short answer with the data behind it. It answers in English and in Portuguese. Comparisons come with a chart, questions about places come with a heat map, and answers about one game come with a replay.

**[gume.lol/en](https://gume.lol/en)** in English, **[gume.lol](https://gume.lol/)** in Portuguese

![Three questions asked on the site. The first is titles per team since 2022, answered with a bar chart. The second is where Robo died the most in 2024, answered with a heat map. The third is the longest game, whose replay opens on the draft, plays on a map with the gold lead below and lists what a player bought](docs/demo.gif)

An LLM writes SQL for each question, and the SQL runs on a read-only DuckDB file with 2,075 games. The data goes inside the games. It has who killed whom and at what second, when each item was bought and where all ten players stood every minute.

Here are some questions it can answer.

- Qual foi o first blood mais rápido de 2026? (*What was the fastest first blood of 2026?*)
- Quem comprou o Gume do Infinito mais rápido em 2024? (*Who bought Infinity Edge the fastest in 2024?*)
- Onde o Robo mais morreu no mapa em 2024? (*Where on the map did Robo die the most in 2024?*)
- Qual a taxa de vitória de quem tinha 5 mil de ouro de vantagem aos 15 minutos em 2026? (*How often did a team with a 5k gold lead at 15 minutes win in 2026?*)

It gets about 91% of its 70 eval questions right, and 91% of the 32 that never shaped the prompt. A question costs about US$ 0.0001, and the API runs on Render's free plan, with 512 MB of RAM and a tenth of a CPU.

## Use it from Claude or ChatGPT

Gume is also an MCP server, so your own assistant can query the same games. It is free, read-only and needs no account. [Add it to Claude](https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Gume&connectorUrl=https%3A%2F%2Fapi.gume.lol%2Fmcp) with the form filled in, or add this address as a custom connector.

```
https://api.gume.lol/mcp
```

The steps for each assistant are at [gume.lol/connect](https://gume.lol/connect). Ask about what happened inside the games, such as where a player dies the most or who has killed them the most. In a test with 30 questions of that kind, asked twice, GPT-6 Luna got 53 of 60 answers right. The server's instructions were tuned on 20 of those questions. On the other 10 it got 14 of 20. What is stored is at [gume.lol/privacy](https://gume.lol/privacy).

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
  Web -->|right or wrong, shared answers| Feedback[Feedback Worker on Cloudflare]
  Feedback --> D1[(D1 SQLite)]
```

The database is built offline and ships inside the Docker image.

```mermaid
flowchart LR
  LP[Leaguepedia] --> Ingest[Ingest]
  Riot[Riot match and timeline JSON] --> Ingest
  Ingest --> Raw[(Raw snapshot)]
  Raw --> Transform[Transform and cross-check]
  Transform --> DB[(gume.duckdb)]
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
| Each minute | Every player's gold, XP, CS, damage and map position, plus each team's gold lead |

Wards placed over time are missing because Riot's timeline skips many of them. Games without Riot's data are left out, and before 2022 there are no level-up times, ability casts or turret plates.

## Design notes

### The SQL is untrusted

The model's SQL is handled as if a stranger had written it. A validator allows only known tables and functions, then the query runs in its own process with a memory limit, no network and no access to the API key. If a query runs away, the app kills that process and the API stays up. Five Claude Code agents attack local copies of the API, the prompt, the site and the data pipeline, and fixed holes get a regression test. The controls and known risks are in [docs/SECURITY.md](docs/SECURITY.md).

### Every question has a budget

A question gets at most 3 SQL attempts, 5 LLM calls and 60 seconds. Spending is limited to US$ 0.11 a day in total and US$ 0.0125 a day per visitor.

### Most of the work happens at build time

The database, the gold leads per minute and the replays are built ahead and ship inside the image, because a tenth of a CPU can't recompute much. The build also compares Leaguepedia with Riot's data game by game and stops on any unexplained mismatch.

### Votes become test cases

Visitors can mark an answer right or wrong. After a manual review, a useful vote can become an eval question.

## Accuracy

Most eval questions have a reference SQL and pass when the rows match it. The others check that the app refuses what it should, or says it has no data. No LLM grades another. Of the 62 reference answers with data, 31 were checked against another site, usually [gol.gg](https://gol.gg).

| Questions | Accuracy | What it says |
| --- | --- | --- |
| 38 `dev` | 92% | The prompt was tuned on these |
| 32 `test` | 91% | These only measure. Expect something near this on a new question |

Measured on 2026-12-31, with each question asked once. Runs vary by several points. An earlier run that day got 84% of the same `test` questions. 2 of the `test` questions are in English and 2 are follow-ups that only make sense after an earlier question. All 4 passed. Two of the three misses fail on almost every run, and the other passes on some. CI reruns the evals when the prompt, schema or data code changes, and fails below 82.5%.

The default model came from an earlier comparison, on 25 questions × 2 runs with only the 2025 data.

| Model | Accuracy | US$ / question | p95 latency |
| --- | --- | --- | --- |
| `qwen4-35b-a3b` (default) | 82% | 0.0001 | 4.6 s |
| `qwen3-6-35b-a3b` | 82% | 0.0004 | 6.7 s |
| `gemma-4-26b-a4b` | 80% | 0.0002 | 3.5 s |
| `qwen3-7-flash` | 76% | 0.0001 | 8.3 s |

The top three were a tie at that sample size, and the default was the cheapest of them. If it is down, the API moves to the next model on its list.

## On the free plan

Measured locally with Render's limits, except the cold start.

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

You can also ask without the site.

```bash
curl localhost:8080/api/ask -H 'Content-Type: application/json' \
  -d '{"question":"Qual foi o first blood mais rápido de 2026?"}'
```

## Tests

The tests never touch the network. Leaguepedia and the LLM are faked with fixtures.

```bash
cd api && ./mvnw verify            # format, lint, tests, coverage
cd web && pnpm run verify          # Prettier, tsc, Vitest, build
cd feedback && pnpm run verify     # the same, and the Worker's bundle
```

The evals call the real LLM and stop at US$ 0.10. Run them from `api/`.

```bash
./mvnw spring-boot:run -Dspring-boot.run.profiles=eval
```

To try the whole app without an LLM key, use the fake LLM. It returns your question as the SQL, so you type SQL in the box. Run this from `api/`.

```bash
python3 -I scripts/fake-llm.py 18089 &
./mvnw -q package -DskipTests
LLM_BASE_URL=http://localhost:18089 LLM_API_KEY=x java -jar target/gume-*.jar
```

To build the Docker image and check its sandbox, build the database first and run this from `api/`.

```bash
scripts/package-data.sh
docker build -t gume:dev --build-context release=dist .
scripts/docker-check.sh gume:dev
```

## Repository

| Path | What |
| --- | --- |
| [`api/`](api/) | Java 25 and Spring Boot, with ingestion, transform, query worker, API, evals, Dockerfile |
| [`web/`](web/) | Vue 3 and TypeScript, with Chart.js for the charts and PixiJS for the replay's map |
| [`feedback/`](feedback/) | Cloudflare Worker and D1 for the votes on answers and the answers people share |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Sandbox, API limits, what gets logged and known risks |
| [`CLAUDE.md`](CLAUDE.md) and [`.claude/rules/`](.claude/rules/) | Every design decision and command |

## License and credits

Code is under [MIT](LICENSE), and [NOTICE](NOTICE) says what is not. Data is derived from [Leaguepedia](https://lol.fandom.com) under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Champion and item names come from Riot's Data Dragon. The game icons in `web/src/replay/icons/` are Riot Games' art, outside the MIT license.

Gume isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
