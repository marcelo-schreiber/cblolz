---
paths:
  - "feedback/**"
---

## Feedback (`feedback/`)

Browser posts straight to the Worker (`https://cblolz-feedback.marcelorissette15.workers.dev`, D1 `cblolz-feedback`). Sends `verdict`, `comment` (after "wrong"), question and the answer as shown (never SQL). Exact origins, 5/min per IP, ≤ 32 KB, strict shape, no control/bidi/invisible characters, 500 rows/day and 20 per client (IPv4 or IPv6 /48); no IP or UA stored, only a keyed hash of the client that changes every day and is deleted when it ends (user decision, 2026-12-27; WB-001). The hash needs the secret `CLIENT_KEY` (`openssl rand -hex 32 | pnpm wrangler secret put CLIENT_KEY`, once): without it nothing is stored (503). New columns = new migration file. Rows are **candidates, never truth**: a good one becomes a `test` eval item with hand-written SQL and `verified: false`; delete rows once reviewed. Deployed by hand (no Cloudflare token in GitHub).

**Keep-awake**: a Cron Trigger (every 10 min, `wrangler.jsonc`) makes the Worker call the API's `/api/status`, so Render's free plan does not sleep (it does after 15 min idle). It never reads the body: Render's waking page was too large for cron-job.org, which it replaces. Render gives 750 free hours a month and this uses up to 744: no second free service in that workspace.
