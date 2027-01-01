---
paths:
  - "api/Dockerfile"
  - "api/.dockerignore"
  - "api/src/main/docker/**"
  - "api/scripts/*docker*"
  - "api/scripts/render-like.sh"
  - "netlify.toml"
  - ".github/workflows/ci.yml"
---

## Deploy

- **Image**: stages `build` → `release` → `data` (transform) → `sandbox` → JRE 25 with AOT caches (`cds-train.sh`; same flags in training and run, `docker-check.sh` verifies). `.dockerignore` is an allowlist; `/app` root-owned; only this platform's DuckDB native. ~239 MB gzip. App flags: `-Xmx128m`, SerialGC, compact headers (`Dockerfile`).
- Measured at `--cpus 0.1`, 512 MB: worker ready 25–28 s after `docker run` (replacement ~5 s), idle ~180 MiB, ~207 after questions; a question without the LLM's time ~0.4 s (0.3 s before 2018–2021); a memory bomb through the API gives 422 with no OOM kill. Render free cold start ~40 s. Memory: read `anon` in `memory.stat` (`docker stats` and `memory.peak` include file cache). Don't busy-poll `/api/status` to time things.
- Render variables: `EMPIRIOLABS_API_KEY`, `SHARE_KEY` (sharing is off without it; the same in the Worker, which goes first), `API_CLIENT_IP` (the only intentional local difference). A private repository would break the image's download of the public Release.
- **Netlify**: `pnpm run verify`, publishes `web/dist`; strict CSP and headers. Moving the API or feedback Worker: change `VITE_API_URL`/`VITE_FEEDBACK_URL` **and** the CSP (and `STATUS_URL` in the Worker for the API); another domain also goes into `API_CORS_ORIGINS` and the Worker's `ALLOWED_ORIGINS`.
- **Domain** (2027-01-01): `gume.lol`, bought at Porkbun, which has its DNS: the root and `www` go to Netlify, `api` to Render, each with its own free certificate. `cblolz.netlify.app` redirects to it (`netlify.toml`).
- Plan: free for now; US$ 7/month once the site is in use.
