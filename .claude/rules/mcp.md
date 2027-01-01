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
- **Nothing a visitor sends is logged** (user decision): `SqlExecutor.runUnlogged` logs only the codes of the problems, in the worker and in the app.
- **What the SDK does that is undone here**: its errors carry the message of whatever exception it was, and its 400 the stack trace (every error is written by `SafeError`; a tool's own failures by `McpTools.safely`); it logs `clientInfo` with its line breaks (its logger is off in `application.yml`).
- **Origin**: any is refused (403). Assistants call from their servers, without one (checked with ChatGPT and Claude Code).
- **Guide**: models convert seconds wrong ("22min07s" for 1,367 s), so `to_seconds(...)` does it in the SQL, and a replay link carries its `time`. The examples run in `McpServerIT`. It names no years or tournaments: the COMMENT of `games` has them, and the data refresh updates it.
- **No login** (2027-01-01): public data, and OAuth needs an authorization server, accounts and tokens to keep. ChatGPT sends an anonymous `openai/subject`; it may only restrict unless the IP is OpenAI's.
- **If capacity runs out, the MCP stops before the site does** (user decision).
- **Charts in the chat** (MCP Apps) only after v1 (user decision).
