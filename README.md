# cblolz

[![Netlify Status](https://api.netlify.com/api/v1/badges/429a040a-2fee-4174-b945-d2a1530e2fae/deploy-status)](https://app.netlify.com/projects/cblolz/deploys)

**A pocket CBLOL analyst.** Ask a question in Portuguese; get a concise answer, the assumptions behind it, and the data used to reach it.

```text
“Quem teve mais first bloods no split 2 de 2025?”
→ “Disamis, com 7 first bloods em 27 jogos.”
```

cblolz turns the question into SQL, checks and runs that SQL against a read-only DuckDB database, then returns the answer and result rows. The SQL stays on the server. The product is in Portuguese for its Brazilian audience; the code and contributor docs are in English.

## Architecture

```mermaid
flowchart LR
  subgraph Data[Data pipeline]
    Leaguepedia[Leaguepedia scoreboards]
    Riot[Riot match and timeline JSON<br/>Data Dragon]
    Ingest[Ingest and cache raw sources]
    Raw[(Versioned raw snapshot)]
    Transform[Deterministic transform<br/>cross-check sources]
    Release[GitHub Release<br/>raw snapshot + database + checksums]
    Image[Docker image build<br/>rebuilds database from snapshot]
    Leaguepedia --> Ingest
    Riot --> Ingest
    Ingest --> Raw --> Transform
    Transform -->|validated DuckDB| Release
    Raw --> Release
    Release --> Image
  end

  subgraph Runtime[Question runtime]
    Fan[Fan's browser]
    Web[Static site<br/>Vite + TypeScript · Netlify]
    API[Spring Boot API · Render]
    LLM[OpenAI-compatible LLM<br/>SQL plan and answer]
    Check[SQL validator<br/>single SELECT]
    Worker[Isolated query worker<br/>separate JVM, resource limits]
    DB[(DuckDB<br/>read-only, no external access)]
    Fan --> Web -->|POST /api/ask| API
    API <-->|generate SQL / write answer| LLM
    API --> Check --> Worker --> DB
    DB -->|rows| Worker --> API
    API -->|answer, assumptions, data| Web --> Fan
  end

  Image -->|ships the database with the app| API
```

## Why it is built this way

| Choice | Reason |
| --- | --- |
| **DuckDB embedded in the app image** | The workload is analytical: aggregates, rankings, and timelines. It needs no separate database service, and a read-only file keeps local runs and deployments simple. |
| **Keep raw sources and rebuild the database** | Leaguepedia scoreboards and Riot match data are checked against each other during transformation. The raw snapshot makes the derived database reproducible and lets the build stop when sources disagree. |
| **Use an LLM as an interpreter, not as the database** | The model proposes SQL and writes a short answer from returned rows. Application code validates the SQL, limits retries and output, and runs queries in a separate worker with operating-system limits. |
| **Serve the web app as a static site** | Vite builds a small TypeScript site for Netlify; the Java API and its LLM key stay on Render. The web tier does not use API compute while someone is browsing. |
| **Ship data with the container** | Render can start with the database already present: no database download, write access, or extra credentials are needed at runtime. |

## Data

The current dataset covers **LTA South 2025**: Split 1, Split 2, Split 2 Playoffs, and Split 3, totaling 194 games. Brazil competed as part of the LTA in 2025; the CBLOL name returns in 2026. The dataset includes Isurus Estral and Leviatán as well as Brazilian teams.

The database has 11 documented tables:

| Tables | Contents |
| --- | --- |
| `teams`, `players`, `champions`, `items` | Reference data |
| `games` | Tournament, date, patch, duration, sides, and winner |
| `team_game_stats`, `player_game_stats` | End-of-game team and player stats |
| `picks_bans` | Draft, in official order |
| `game_events` | Kills, objectives, and structures with timestamps and participants |
| `player_frames` | Gold, XP, and CS for each player, minute by minute |
| `item_purchases` | Purchases and timestamps |

Every game's scoreboard is cross-checked between Leaguepedia and Riot's match JSON, and timeline totals are checked against the game totals. A mismatch stops the database build. The results were also compared with [gol.gg](https://gol.gg) for all four tournaments.

The compressed raw snapshot and ready-to-use database are published as a versioned [GitHub Release](../../releases), with `SHA256SUMS`. To download them into `api/raw/` and `api/data/`:

```bash
cd api
scripts/fetch-data.sh data-lta-south-2025-v2
```

The download script needs `bash`, `curl`, `tar`, `zstd`, and `sha256sum`. If the repository is private, authenticate with GitHub CLI and provide its token to the script, for example `GH_TOKEN="$(gh auth token)" scripts/fetch-data.sh data-lta-south-2025-v2`.

## Run locally

### Requirements

- Java 25 and Node.js 26 (pinned in `api/.tool-versions` and `web/.tool-versions`)
- pnpm 12.28.0 for the web app
- `mise` can install the pinned Java and Node versions: run `mise install` from `api/` and `web/`
- A local `.env` in `api/` with an LLM provider key to ask real questions. `LLM_API_KEY` is supported; `EMPIRIOLABS_API_KEY` is also accepted by the default provider configuration. Keep this file out of git.

### 1. Get the database and start the API

```bash
cd api
mise install
scripts/fetch-data.sh data-lta-south-2025-v2
```

Create `api/.env` with your key, then start Spring Boot:

```dotenv
LLM_API_KEY=your-key
```

```bash
./mvnw spring-boot:run
```

The API listens on `http://localhost:8080`. Without a provider key, it can start, but it cannot answer questions. The default provider URL and model chain are configured in `api/src/main/resources/application.yml`; use `LLM_BASE_URL` and `LLM_MODEL` to override them.

To ask it directly:

```bash
curl http://localhost:8080/api/ask \
  -H 'Content-Type: application/json' \
  -d '{"question":"Quem teve mais first bloods no split 2 de 2025?"}'
```

### 2. Start the website

In another terminal:

```bash
cd web
mise install
mise use -g pnpm@12.28.0
pnpm install
pnpm dev
```

Open `http://localhost:5173`. Vite proxies `/api` to the local API on port 8080. If pnpm 12.28.0 is already installed, skip `mise use -g`.

### Rebuild the dataset from source

The Release is the quickest local setup and does not require Leaguepedia credentials. To re-ingest from Leaguepedia, set a Leaguepedia Bot Password in `api/.env`, then run these commands from `api/`:

```bash
./mvnw spring-boot:run -Dspring-boot.run.profiles=ingest
./mvnw spring-boot:run -Dspring-boot.run.profiles=transform
```

The first ingestion takes roughly 5–10 minutes and respects Leaguepedia's rate limits. Transformation builds `api/data/cblolz.duckdb` from the cached raw data.

## Test and verify

These are the same main checks used in CI and Netlify:

```bash
# Backend: from api/
./mvnw verify

# Front end: from web/
pnpm run verify
```

Backend verification includes formatting, compiler warnings as errors, unit and integration tests, and a minimum line-coverage gate. The normal test suite uses fixtures and does not call Leaguepedia or an LLM. Front-end verification runs Prettier, strict TypeScript checks, Vitest, and a production build.

The Docker image and its worker isolation have a separate check (requires Docker and the data snapshot):

```bash
# From api/, after fetching data
scripts/package-data.sh
docker build -t cblolz:dev --build-context release=dist .
scripts/docker-check.sh cblolz:dev
```

For real-model answer-quality evaluations, run this from `api/` after fetching the database:

```bash
./mvnw spring-boot:run -Dspring-boot.run.profiles=eval
```

This makes paid LLM calls; the default per-run budget is US$ 0.10. See [`CLAUDE.md`](CLAUDE.md) for model selection, filters, and report details.

## Project layout

- [`api/`](api/): Java 25, Spring Boot, ingestion and transformation, DuckDB query worker, API, evals, and Docker image. Backend commands run from this directory.
- [`web/`](web/): Vite + TypeScript single-page site, with no UI framework.
- [`docs/SECURITY.md`](docs/SECURITY.md): public summary of the query sandbox, API limits, and logging.
- [`CLAUDE.md`](CLAUDE.md): detailed architecture, design decisions, operational notes, and development commands.

## Stack

Java 25 · Spring Boot 3 · Spring AI · DuckDB · Vite 8 · TypeScript 7 · Vitest · Netlify · Render

The model provider is configurable through environment variables and uses an OpenAI-compatible API. The SQL is a single `SELECT`, validated in application code, then executed by a separate read-only worker with time and memory limits. See [the security notes](docs/SECURITY.md) for the full boundary and controls.

## License and credits

- **Code:** [MIT](LICENSE).
- **Data:** derived from [Leaguepedia](https://lol.fandom.com), licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The database and raw data published in Releases use the same license, with credit to Leaguepedia and its editors. Champion and item names come from Riot Games' Data Dragon.

cblolz isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
