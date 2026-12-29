---
paths:
  - "feedback/**"
---

## Feedback (`feedback/`)

Browser posts straight to the Worker (`https://cblolz-feedback.marcelorissette15.workers.dev`, D1 `cblolz-feedback`). Sends `verdict`, `comment` (after "wrong"), question and the answer as shown (never SQL). Exact origins, 5/min per IP, ≤ 32 KB, strict shape, no control/bidi/invisible characters, 500 rows/day and 20 per client (IPv4 or IPv6 /48); no IP or UA stored, only a keyed hash of the client that changes every day and is deleted when it ends (user decision, 2026-12-27; WB-001). The hash needs the secret `CLIENT_KEY` (`openssl rand -hex 32 | pnpm wrangler secret put CLIENT_KEY`, once): without it nothing is stored (503). New columns = new migration file. Rows are **candidates, never truth**: a good one becomes a `test` eval item with hand-written SQL and `verified: false`; delete rows once reviewed. Deployed by hand (no Cloudflare token in GitHub).

**Shared answers** (user decision, 2026-12-29: any answer, even a wrong one): `POST /share` `{token}` checks the API's signature (`src/share.ts`), stores the JSON it holds and answers `{id}`; `GET /share/{id}` gives it back. The id comes from the content, so an answer has one link however often it is shared. Without the signature anyone could put a text of their own under the site's name. 5/min per client to share and 60/min to open (approximate), 300 new ones a day; no cap per client, since each row takes a new answer of the API, which has one. Kept until deleted by hand: `pnpm wrangler d1 execute cblolz-feedback --remote --command "DELETE FROM shares WHERE id = '...'"` (browsers keep one they opened for up to 1 h). Secret `SHARE_KEY`: the same as on Render; changing it only stops the sharing of answers given before.

**Keep-awake**: a Cron Trigger (every 10 min, `wrangler.jsonc`) makes the Worker call the API's `/api/status`, so Render's free plan does not sleep (it does after 15 min idle). It never reads the body: Render's waking page was too large for cron-job.org, which it replaces. Render gives 750 free hours a month and this uses up to 744: no second free service in that workspace.
