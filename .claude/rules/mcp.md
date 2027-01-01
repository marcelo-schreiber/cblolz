---
paths:
  - "api/src/main/java/com/cblolz/mcp/**"
  - "api/src/test/java/com/cblolz/mcp/**"
  - "api/src/main/resources/mcp/**"
---

## MCP server (`com.cblolz.mcp`)

`POST /mcp`: the visitor's own assistant (Claude, ChatGPT) writes the SQL and the answer, and the app only runs the query, so it costs no LLM of ours. Plan approved 2026-12-31, one PR per stage (Roadmap 19). **Off unless `MCP_ENABLED=true`**: while off, `/mcp` is an unknown address (404).

- **Library**: the official Java SDK, `mcp-core` + `mcp-json-jackson2` (the `mcp` artifact brings Jackson 3; Spring AI's starter, 29 jars). Stateless transport: plain JSON, no session, GET is 405. Protocol up to 2025-11-25; Claude Code and ChatGPT try `server/discover` (2026-07-28) first and fall back to `initialize`.
- **Two tools**: `get_schema` (`mcp/guide.md` plus the tables with their COMMENTs) and `run_query` (one SELECT, 4,000 characters; rows as compact JSON, up to 10 replay links when a column holds only game ids). No `get_replay`: the link comes with the rows.
- **Language** (user decision, an exception to the project's rule): descriptions, guide and errors in English (`McpFeedback`), COMMENTs in Portuguese, and the assistant answers in the user's language. `SqlPrompt` and `QueryFeedback` are the site's prompt: do not change them for the MCP.
- **Security is the executor's**: `run_query` goes through `SafeQueryExecutor` like the site's SQL, with no shortcut. The input is an attacker's, who here writes the exact SQL.
- **Which questions** (user, 2027-01-01): an assistant answers records and totals (longest game, titles, KDA) from the web, without calling cblolz. What no other site has is what happened inside the games: where a player dies on the map, gold minute by minute, who kills whom and when, what was bought first. Measure (19.4) and show on the install page (19.5) questions of that kind.
- **Checked with Claude on the web** (2027-01-01): its calls come from the listed addresses, as `Claude-User`. "Where does Tinowns die the most" gave the right numbers (663 deaths in 372 games), after one query refused for long labels, which it fixed by itself.
- **Names from the wiki** reach the visitor's assistant, which may hold other tools. Code keeps links, markup and roles out of them when the database is built (`data.md`), the data PR shows every new one, and every answer with rows starts with `about`, which says they are data (SC-014).
- **Nothing a visitor sends is logged** (user decision): `SqlExecutor.runUnlogged` logs only the codes of the problems, in the worker and in the app.
- **What the SDK does that is undone here**: its errors carry the message of whatever exception it was, and its 400 the stack trace (every error is written by `SafeError`; a tool's own failures by `McpTools.safely`); it logs `clientInfo` with its line breaks (its logger is off in `application.yml`).
- **Origin**: any is refused (403). Opened in a browser, the address says what it is for (405, `ApiErrorController`). What an assistant can cause by itself (too large, not JSON) is also in English. Assistants call from their servers, without one (checked with ChatGPT and Claude Code).
- **Guide**: models convert seconds wrong ("22min07s" for 1,367 s), so `to_seconds(...)` does it in the SQL, and a replay link carries its `time`. The examples run in `McpServerIT`. It names no years or tournaments: the COMMENT of `games` has them, and the data refresh updates it.
- **No login in v1** (user decision, 2027-01-01): public data, and OAuth needs an authorization server, accounts and tokens to keep, and a sign-in before the first question. After v1, sooner if `MCP_QUERY_LIMITED_EVERYONE` grows with honest use: the person then takes the address's place in `McpCaller.keys`. The limits on everyone stay, as anyone can make accounts.
- **Limits** (`McpLimits`, `mcp.*` in `application.yml`; measured 2027-01-01 at 0.1 CPU, 75 s each: with light or heavy MCP queries all the time, every question of the site was answered, median 0.2 s as without them; 234 light queries passed; in a flood of requests the median was 0.3 s). If capacity runs out, the MCP stops before the site does (user decision), so the main ones are on everyone together:
  - one query at a time, so one of the executor's two slots is always the site's. The next waits 5 s: an assistant's parallel calls queue instead of being refused.
  - 12 s of the worker's time per minute, charged after each query for at most the 7 s one can run (the rest is waiting for a worker to start); one that runs out of time or memory costs 15 s more, and the same SQL is refused for 1 h.
  - 32 KB of rows per answer and 100 MB a day for all of `/mcp` (`McpBytesFilter`): Render's 5 GB a month suspend the site too.
  - Requests of any kind: 600/min per address (HTTP 429, `ApiConfiguration`), Claude's included. It is for floods, which cost the site CPU: 150 tool calls, more than the worker's share allows.
  - Per client, only so that one does not use up everyone's: 20 queries/min and 200/h with the site's backoff (`RateLimiter`, in an instance of its own). A client is an address, except Claude's, which all its users share, and ChatGPT's `openai/subject`, hashed. Anyone can write a subject, so it only adds a limit, and OpenAI's list of addresses is not needed. Accepted: two ChatGPT users behind one address share its limit and its backoff (one person's 13 calls came from 15 addresses).
  - Red team of 2027-01-01: under queries made to kill the worker, no question of the site failed, and one caught in a restart took up to 12 s. A higher charge for heavy queries was not taken: one honest heavy query would then stop everyone's for longer.
  - A refused query is an `isError` in English that says how long to wait.
- **Usage** (`McpUsage`, in `API_STATS`): `MCP_CHAT_CLAUDE|CHATGPT|OTHER` (calls to `get_schema`, about one per conversation), `MCP_CHATGPT_PERSON` (people of the day; a restart counts them again) and `MCP_QUERY_<outcome>`. No address, id or SQL.
- **Charts in the chat** (MCP Apps) only after v1 (user decision).
