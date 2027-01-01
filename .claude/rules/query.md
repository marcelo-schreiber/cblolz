---
paths:
  - "api/src/main/java/com/cblolz/query/**"
  - "api/src/test/java/com/cblolz/query/**"
  - "api/src/main/docker/**"
---

## SQL security (`com.cblolz.query`)

Security never depends on the prompt. SQL runs in a separate **worker** process.

- **App** (`SafeQueryExecutor`): size limit, semaphore (2), deadline after which the worker is **killed** (DuckDB doesn't interrupt planning), replaced after memory errors and when an answer leaves less than 16 MB under its cap (RT-020: DuckDB keeps what a query took, and from ~306 of 320 MB on, one of the next few queries always failed; normal use stays below 300). If that query took 16 MB or more itself, with no other beside it, it fails as `MEMORY`, backoff included.
- **Worker** (`QueryWorker`, `WorkerProcess`, `WorkerCommand`, `WorkerLogs`): `ulimit -d` 320 MB and `-s` 256 KB (fail closed), empty environment, one JSON line per message with replies on fd 3, bounded stderr, one log line per event, exits if the parent dies, both query threads created at the start (12 MB each: created later, there may be no room).
- **DuckDB** (`ReadOnlyDatabase`): read-only, no external access or extensions, memory/thread/temp limits, `max_expression_depth=100`, `lock_configuration`; settings verified on open. Connection per query; `SELECT 1` after an error.
- **Validator** (`SqlValidator`): allowlists of expression kinds, FROM and functions over DuckDB's parse tree (unknown = refused; recheck on driver bumps). No `list_aggregate` (RT-019). Free text capped: literal ≤ 50 (200 total), alias ≤ 40 (all made-up names ≤ 200), not applied to the executor's wrapper.
- **`PlanCost`** (RT-010/BB-002): after validating, `EXPLAIN (FORMAT JSON)`; a step over 500 million estimated rows is refused (`TOO_MANY_ROWS`, the model may fix it). DuckDB's estimates can be far too high: the largest of 1,134 real queries was 118 million and ran in 37 ms. Also refused: a `string_agg`/`list` over more than 100,000 estimated rows (`TOO_MANY_COLLECTED`; real queries reach 6,580, the bombs 425,780, all of `game_events` 90,921). Rechecked with 2018–2021: the same queries reach 49 million rows and 9,307 collected. Recheck with 2016–2017.
- **Seccomp** (`cblolz-sandbox`, `src/main/docker/sandbox.c`): no network, processes, signals, ptrace or escape syscalls; the worker must report it (`QUERY_WORKER_SANDBOX`).
- **One behavior everywhere, Render's** (user decision): tests run with Render's restrictions or looser. Render drops all capabilities (`CapEff=0`, `NoNewPrivs=1`, `Seccomp=0`, AppArmor), so no uid switching. Key protection: `java`/`tini` execute-only (app non-dumpable; `QUERY_WORKER_REQUIRE_NON_DUMPABLE_APP`) and the entrypoint moves the key from the environment to a file read and deleted at startup (`SecretFiles`). Outside Docker these protections don't exist.
- **Worker memory cap 320 MB** (user decision): `ulimit -d` counts `VmData`, which settles ~270 MB and creeps slowly (not a leak); 256 MB killed the worker, 320 MB ran 11,100 queries clean. Worst case on Render: app ~150 MB + worker 320 MB < 512 MB. The eval runner retries a reference that runs out of memory once.
- **Residual**: native code in the worker could write `/tmp` and read public files, and memory bombs from many IPs can keep the one worker restarting (RT-010, bounded by the per-IP backoff). Measurements in `api/security/open-findings.md` (local).
- **`runUnlogged`** (MCP, `mcp.md`): the same run, but the log gets only the problems' codes, never the SQL nor DuckDB's message, which quotes it.
- **Errors** carry `QueryProblem` data (code + args, bounded and re-checked), never sentences; `analyst.QueryFeedback` words them. DuckDB messages are **parsed by format with an allowlist** (`DuckDbError`); rerun `DuckDbErrorTest` on driver bumps.
- **Fixed queries** (`FixedQuery`): the SQL of the game catalog, the misspelled names and the names with a dot lives in the code; the app sends the worker a name and, only for a query that takes one, a bound argument; no validator (the catalog reads `media`), same worker, slots and deadlines, their own row and size limits.
- `REJECTED`/`ERROR`: feedback to the LLM, new SQL. `TIMEOUT`/`MEMORY`: end the question. `BUSY`: retry once after 2 s. `UNAVAILABLE`: tell the user. Tests use `QueryEngine` over `TestDatabase.fixture()`.
