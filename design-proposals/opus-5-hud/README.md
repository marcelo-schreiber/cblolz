# O5 · HUD

In-game client HUD: glow, hextech gold and blue. Port 5205.

## Stack

- Vite 8.4.2, TypeScript 7.0.2.
- UI: Lit 3.3.3 web components (`cz-app`, `cz-chart`, `cz-replay`), shadow DOM and `static styles`, no decorators.
- Charts: uPlot 1.6.32 (bar, line, scatter as points-only series with null gaps). uPlot has no pie, so the donut is a small hand-drawn canvas with a glow.
- Map and replay: PixiJS 8.23.0 (WebGL). Champions are sprites with circular masks, team rings and a pulsing glow, and fights and objectives show as expanding rings. `pixi.js/unsafe-eval` is imported so Pixi never needs `eval`.
- Fonts: @fontsource-variable/cinzel 5.3.1 (display; stands in for the client's serif), @fontsource/rajdhani 5.3.1 (UI).

## Idea

A **game-client launcher**: left nav rail (Início, Respostas, Replay; a bottom bar on phones), a top bar with a friends-list-style status dot, and gold-cornered frames. The home page has the gold "cblolz" title, the question box with a hexagonal **PERGUNTAR** button, and the examples as **mission cards**. Answers use a **match-history** layout: every question is a row on the left, and the right side has the answer, the items as tiles, the assumptions, then **tabs** (Gráfico | Dados). Waiting reads as a **queue**: "Procurando a resposta" with a spinning hextech ring and a queue timer, and "Sair da fila" cancels. A rate limit is "Fila bloqueada" with the low-priority-queue countdown. The replay is **spectator mode**: a score bar on top whose halves are tinted and underlined in each team's color (the idea from O1), roster cards with level, K/D/A, items and CS on both sides, the WebGL map with the kill feed in its own column beside it (below it on phones), and a bottom timeline whose uPlot gold chart is also the scrubber (click to seek), with 10×, 30× and 60× speed.

Dark only: the look is the game client's. The "Estados" button in the top bar (or Shift+D) switches states.

## Routes (every state is a URL)

| URL | Shows |
|-----|-------|
| `/` | Home |
| `/?a=bar` · `pie` · `scatter` · `line` · `map` · `text` | Answer view for each fixture |
| `/?view=replay&m=24` | Game replay at minute 24 |
| `/?state=loading` · `asleep` · `rate` · `unavailable` · `error` · `empty` | Question states |
| `/?status=checking` · `ready` · `waking` · `offline` · `unavailable` | Server status pill |

Typing a question runs a fake API (`src/core/mock.ts`): about 1.5 s, then the closest fixture.

## Build (`pnpm build`)

| Asset | Raw | Gzip |
|-------|-----|------|
| JS (entry) | 536.0 kB | 156.3 kB |
| JS (Pixi chunks, loaded on first map) | ≈ 295 kB | ≈ 81 kB |
| CSS (global; components carry theirs) | 4.9 kB | 1.1 kB |

Pixi is most of the weight. Lit is about 6 kB, uPlot about 20 kB and the fixtures about 16 kB, all gzipped. Fonts: 359 kB of woff2 across subsets.

## Keep or drop for production

- **Keep**: tabs that keep the chart and the table one tap apart, the gold chart used as the scrubber, the queue metaphor for waiting (it explains the wait without a FAQ), and Lit, which is small, works without a framework and adopts the CSS.
- **Drop**: PixiJS for the answer map. WebGL for 50 dots is overkill, and an SVG or canvas does it in a few kB. Keep Pixi only if the replay grows (16.4 with smooth movement, many sprites), and then load it with `import()` only on the replay route.
- uPlot is the fastest and smallest real chart library of the five, but it has no pie and no horizontal bars, and scatter takes the null-gap trick.

## Fit with the real site

- **CSP**: Lit adopts `static styles` as constructable stylesheets, so there is no `<style>` in the light DOM. uPlot's CSS is imported as a string and adopted the same way. uPlot and Pixi size their canvases through the CSSOM, which `style-src` allows. `pixi.js/unsafe-eval` removes the need for `'unsafe-eval'`. Pixi loads textures with `fetch`/`createImageBitmap` from our own origin, so `connect-src 'self'` must allow it.
- **Text**: Lit's `html` escapes interpolations, and no `unsafeHTML` is used. The uPlot legend shows column names from the result (the hint names columns only).
- **Weight**: heavy if Pixi stays in the main bundle. See above.
- **Accessibility**: the tabs carry roles, the kill feed is `aria-live`, and the canvases have labels. WebGL output is not readable by screen readers, so the roster cards and the feed are the text version. Reduced motion stops the ring, pulse and Pixi glow animations.
- **Values without a mouse**: bars print their values; line, scatter and the answer map have a readout line under the chart (`aria-live`) that hover, a tap or ← → / Home / End fill with the picked row in words. The chart and the map take focus.

`src/core/` is the same in all five Opus proposals: fixture loading (JSON bundled, images as hashed assets with `assetsInlineLimit: 0`), the replay model (positions interpolated between minute frames, K/D/A and objective tallies at any second, final-build items shown from their first purchase), the `chartHint` resolver (unknown type or column means no chart) and the fake API. Only the UI differs.

## Fixed after the vote (2026-12-16)

- The replay fits a 1440x900 screen: on desktop it takes the viewport's height, the map is sized by the free height, and the gold chart is 130 px tall.
- The kill feed no longer covers the map: it has its own column (below the map on phones).
- The scatter legend shows names only (`live: false`) instead of `--` while nothing is hovered.
- Chart values no longer need a mouse (see Accessibility).
- Pixi: an app destroyed while `Application.init` is still running is released when init resolves; the answer map no longer adds a resize listener per call.
- Phones: the score bar and the timeline's speed buttons no longer push the page sideways.

## Known limits

- Plain `firefox --headless --screenshot` does not wait for WebGL, so the map is black in `screenshots/`; it draws in a real browser. Its mobile window is also wider than asked and cropped: check 375 px inside a 375 px iframe.
