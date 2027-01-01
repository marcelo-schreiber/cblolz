---
paths:
  - "api/src/main/java/com/cblolz/api/**"
  - "api/src/test/java/com/cblolz/api/**"
  - "api/src/main/java/com/cblolz/replay/**"
  - "api/src/test/java/com/cblolz/replay/**"
  - "api/src/main/resources/application.yml"
---

## API (`com.cblolz.api`)

- `POST /api/ask` `{"question": "...", "language": "en"}` (`language` is optional: `pt-BR`, the default, or `en`; anything else is 400; body ≤ 8 KB, ≤ 500 chars, JSON string). Errors as `{error, message}`: 400/415 `INVALID_REQUEST`, 400 `INVALID_QUESTION`, 413, 403 `ORIGIN_NOT_ALLOWED`, 429 `RATE_LIMITED`/`DAILY_LIMIT`, 422 `NO_VALID_SQL`, 503 `BUSY`/`UNAVAILABLE`, 504 `TIMEOUT`, 404/405, 500 `INTERNAL` (`ApiExceptionHandler`).
- `previous` in the request (optional, 2026-12-31): the turns before a follow-up, `[{"question", "answer"}]`, oldest first, at most 2 and 1,500 bytes of text in all, no control characters, or 400. `question` in the answer is then the full question it was read as (`analyst.md`), null for a first question. `share` signs the full question. `API_STATS` counts them as `FOLLOW_UP`.
- `games` in the answer (`replay.AnswerGames`): the first text column whose every value is a game of `GameCatalog`, plus a "Segundo do lance" (or "Second of the play") column for a play.
- `heatMap` in the answer: `{size, cells}`, 48 × 48 counts row by row from the map's top left, or null. With it, `chart` is null and `data` holds the counts by region.
- `share` in the answer (`ShareTokens`): the question, the time, the language and the answer, gzipped and signed with `SHARE_KEY` (HMAC-SHA256; the Worker has the same key), so only what the API answered can be shared. Null without the key. 32 characters or more, or the app does not start.
- **Limits**: 2 concurrent questions (10 s wait); per client 5/min, 30/h, 1 at a time, **US$ 0.0125/day reserved** (user decision, 2026-12-31, for follow-ups) before a question starts; bounded table that keeps penalized clients; backoff after a heavy query (1 min doubling to 1 h; 6 heavy/min overall → 1 h); never a global pause. Client = IPv4 or IPv6 /64 (`ClientIp`, no DNS); on Render `API_CLIENT_IP=x-forwarded-for-last`. Logs hold only a keyed hash (LGPD). Tomcat: 100 connections, 10 s of silence, 8 KB headers. `RequestBodyFilter` (BB-003), on every path (the health check reads JSON bodies too), receives the whole body first: 5 s in all, 5 at a time per client, and a refused body is not waited for (`max-swallow-size: 0`). Bodies in chunks are refused on every path but `OPTIONS *` (`ChunkedBodyValve`, 411: Tomcat reads a chunk header inside one read, past any time limit; Render's proxy sends a `Content-Length` even for them, checked 2026-12-23). Spring's form filter is off: it reads whole bodies before our filter (so is multipart, not used). Render's docs say slow requests are not fully covered by its edge.
- `GET /api/games/{id}/replay` (`ReplayController`, `replay.ReplayFiles`): game, players, events, gold and players per minute, purchases, VOD links, one JSON (~85 KB, sent as the ~12 KB gzip file) from the files of the transform (no LLM, no budget, no worker); `Cache-Control` 1 h; 404 `NOT_FOUND`; 20/min per client (`api.replay-per-minute`).
- `GET /api/status` (`ready|starting|unavailable`, never starts a worker) and `/actuator/health` (only actuator endpoint) under a loose probe limit (120/min). Another site's page (`Sec-Fetch-Site: cross-site` without `Origin`: images, scripts) gets 403 on every limited path except `/mcp` (`mcp.md`) and does not count, so it cannot use up a visitor's limits (WB-003). `/error` answers in the same shape.
- **CORS**: exact origins in `API_CORS_ORIGINS` (default `https://gume.lol` and, until the rename ends, `https://cblolz.netlify.app`); other origins 403; no `Origin` passes.
- `API_STATS` log line every 15 min (counts and spend, no IP or question, the MCP server's included; `OVER_RESERVATION` = calls that cost more than they reserved; `TEXT_REFUSED` = answers that lost their text or list to `AnswerCheck`, also counted as `OK`).
