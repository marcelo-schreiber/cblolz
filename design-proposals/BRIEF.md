# cblolz UI/UX redesign: proposal round

cblolz (repo root `../`) is a pocket CBLOL (Brazilian League of Legends league) analyst. A person
asks a question in Portuguese, an LLM writes SQL, the SQL runs on a read-only DuckDB, and
`POST /api/ask` returns `{answer, items, assumptions, data: {columns, rows}, notes}`. Read
`../CLAUDE.md` (sections "Front end behavior", "Conventions", "Roadmap" items 15 and 16) and the
current site in `../web/` (`index.html`, `src/`, `DESIGN.md`) before you start.

Three models make 10 proposals in total: Claude Opus makes 5, GPT Luna 3, Gemini Hydrogen 2. Every
proposal has its **own stack and its own look** (table below) so nothing repeats. Stick to your row;
if a library in your row turns out unusable, pick a replacement that no other row uses and say why in
your README.

| Id | Model | Folder | UI / styling | Charts | Map + replay | Look and feel | Port |
|----|-------|--------|--------------|--------|--------------|---------------|------|
| O1 | Opus | `opus-1-broadcast` | Plain CSS (custom properties, container queries), no deps | Hand-written SVG | SVG | Esports broadcast overlay: dark, angular, team-color bars | 5201 |
| O2 | Opus | `opus-2-terminal` | Tailwind CSS v4 | Apache ECharts | ECharts (scatter/lines on the map image) | Dense data terminal (Bloomberg-like), monospace numbers, keyboard first | 5202 |
| O3 | Opus | `opus-3-magazine` | Web Awesome / Shoelace web components | Chart.js | Canvas 2D by hand | Light editorial magazine, big type, generous whitespace | 5203 |
| O4 | Opus | `opus-4-newspaper` | Open Props | Observable Plot | D3 (d3-zoom, d3-scale) | Brazilian sports newspaper, print grid, serif headlines | 5204 |
| O5 | Opus | `opus-5-hud` | Lit web components | uPlot | PixiJS (WebGL) | In-game client HUD, glow, hextech gold/blue | 5205 |
| L1 | Luna | `luna-1-swiss` | Svelte 5 | LayerCake | Leaflet (`CRS.Simple`, zoomable map) | Swiss minimal, strict grid, one accent color | 5206 |
| L2 | Luna | `luna-2-chat` | Bulma | ApexCharts | Konva | Conversational: answers as a chat thread, playful, mobile first | 5207 |
| L3 | Luna | `luna-3-notebook` | CSS Modules (Vite) | Vega-Lite (vega-embed) | Vega-Lite (image mark + points) | Analyst notebook: cells, question → result blocks | 5208 |
| H1 | Hydrogen | `hydrogen-1-saas` | React + shadcn/ui (Radix + Tailwind) | Recharts | visx (zoom) | Modern SaaS dashboard, cards, command palette | 5209 |
| H2 | Hydrogen | `hydrogen-2-scoreboard` | Bootstrap 5 | Plotly.js | Plotly (layout image + scatter) | Stadium scoreboard / retro LED | 5210 |

## What every proposal shows

Copy is **Portuguese (pt-BR)**, code and README in English. All screens work at 375 px wide and at
1440 px. Light and dark if your look allows it (say if not).

1. **Home**: `h1` "cblolz", one short line under it, the question box, 3–4 example questions, a server
   status pill (`Conectando`, `Pronto`, `Acordando`, `Sem conexão`, `Indisponível`), a short FAQ and
   credits (Leaguepedia CC BY-SA 3.0, Riot fan-project notice). Minimum copy: no marketing sections.
2. **Answer view** for each item of `_fixtures/answers.json` (let the viewer switch between them, e.g.
   clicking an example): answer text, the items list, assumptions and notes, the data table, and the
   chart named by `chartHint` (bar, pie, scatter, line, map of points). `chartHint` is the proposed
   roadmap contract 16.1: the LLM only names a type and **columns**; the chart draws the rows. The
   `text` item has no chart: show how a no-chart answer looks.
3. **Loading, empty and error states** (a question that takes ~10 s; `RATE_LIMITED` with a wait;
   server asleep). A toggle or a hidden debug menu to show them is fine.
4. **Game replay** for the game in `_fixtures/` (CBLOL 2026 Split 2 final, game 5, FURIA vs LØS):
   - gold-difference timeline per minute (`team_frames.json`, `gold_diff` is the team's lead) with
     markers for kills, dragons (by `subtype`), grubs, herald, baron, atakhan, towers, inhibitors
     (`events.json`; markers above for one side, below for the other);
   - Summoner's Rift minimap (`img/map/map11.png`) with the 10 champions (`img/champion/<ddragon_key>.png`,
     ring in team color) at their `player_frames.json` position for the selected minute;
   - kill feed (`events.json`, `event_type = 'kill'`) synced to the time;
   - a minute slider with play/pause driving all three; scoreboard with players, KDA, items
     (`img/item/<id>.png`).
   Map coordinates: Riot units, x and y from about 0 to 14,900, origin **bottom-left** (blue base),
   so y must be flipped for screen space.
   Where it sits (a page, a modal, a drawer opened from an answer) is your design call.

## Rules

- Work only inside your own folders under `design-proposals/`. Never touch `../web`, `../api`,
  `../feedback`, `../CLAUDE.md`, `_fixtures/` or another model's folders. Do not commit.
- Each proposal is a standalone Vite project (TypeScript) with its own `package.json`, **pnpm only**,
  versions pinned exactly. Read fixtures by relative import or copy them into the project's public
  folder at build time; no network at runtime (fonts and images self-hosted, no CDNs).
- Security habits of the real site still apply: text from the API goes in as text (`textContent`
  or the framework's escaping, never `innerHTML` / `dangerouslySetInnerHTML` / `{@html}`).
- `pnpm install && pnpm dev` must work on port in the table (`--strictPort`); `pnpm build` must pass.
- Screenshots: `firefox --headless --window-size=1440,900 --screenshot <file> <url>` works on this
  machine (also `--window-size=375,812`). Save `screenshots/home-desktop.png`, `home-mobile.png`,
  `answer-<id>-desktop.png` for at least `bar` and `map`, and `replay-desktop.png`, `replay-mobile.png`.
  Add query strings or hash routes so each state is reachable by URL for screenshots.
- `README.md` in each proposal: stack with versions, the idea in 3–5 lines, `pnpm build` output size
  (JS and CSS, gzip), what you would keep or drop for production, and how it fits the real site's
  constraints (no inline style under a strict CSP, `textContent`, page weight, Netlify static).
- Then write `design-proposals/<model>-SUMMARY.md` (e.g. `opus-SUMMARY.md`) listing your proposals.
