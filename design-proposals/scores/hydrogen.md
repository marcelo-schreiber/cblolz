# Hydrogen scoring

Scored strictly on visuals, UI, UX, typography, hierarchy, 1440 px and 375 px layouts, chart/table clarity, game replay usability, interaction, loading/error states, and CBLOL pt-BR fan fit.

| Id | Score /10 | Best thing | Worst thing |
|----|-----------|------------|-------------|
| O2 | 9.0 | Whole replay (map + 3-min movement trails, gold/objectives, kill log, full 10-player scoreboard) fits on one 1440×900 screen with keyboard-first flow and dark/light themes | Dense monospace terminal aesthetic feels utilitarian for casual fans; minor right-edge clipping on scatter X-axis title and home footer credits |
| O5 | 8.5 | Unmistakable LoL client HUD with match-history tabs, hextech queue/rate-limit metaphors, and crisp PixiJS minimap | Replay scrubber and gold chart sit below the 900 px fold, the overlaid kill feed covers the top-right of the map, and scatter legend shows `--` when idle |
| O4 | 8.0 | Authentic Brazilian sports newspaper voice (answer-as-headline, waffle chart for pie, D3-zoomable map, minute-by-minute narration, day/night editions) | Heavy masthead + nav + headline eat ~500 px vertically on inner pages, pushing waffle labels, half the map, and replay gold curve below the fold |
| O3 | 7.5 | Editorial magazine typography, bold pull-quote highlight (`429`, `226`), clean Chart.js figures, and scrollytelling replay concept | Oversized headlines push charts and the active half of the replay map below the fold; scroll-driven clock needs an initial scroll and doesn't auto-scroll on play |
| O1 | 7.0 | Broadcast-grade graphics package with lower-third + amber assumptions ticker and a TV-ready spectator score bug | `.has-result .lead { display: none }` hides the #1 item (`Duduhh 429` / `Nuvem 226`) from both the bar chart and ranking list; mobile replay map clips slightly on the right |
| L1 | 5.0 | Clean Swiss typographic grid, calm hierarchy, and tidy mobile stacking without overlapping floating buttons | Double-flipped Y-axis in Leaflet `CRS.Simple` puts champions in the wrong map quadrants; gold line overflows right, event circles overlap, bar drops 2 rows, and scatter/line lack axes |
| L3 | 4.5 | Clear `In [01]` notebook cell framing (`question → answer → chart → table`) and Vega-Lite `rota` color encoding on scatter | Broken Vega-Lite map image alignment (answer dots shifted off the map; replay renders two overlapping offset maps with double-flipped positions), raw `x`/`y` axis labels, and slider stuck at 0 on load |
| L2 | 4.0 | Friendly conversational bubble thread that cleanly separates the user's question from the analyst card and keeps raw data one tap away | Pie chart renders completely blank, long example chip overflows off both sides of 375 px mobile, Konva map leaves an empty gray margin with overlapping dark labels, and slider stays at 0 on `?minute=24` |

## Notes by proposal

### O2 · `opus-2-terminal` (9.0/10)
O2 delivers the strongest information hierarchy and screen economy of the set: on 1440×900 every answer view puts the summary, inline item bars, assumptions log, ECharts chart, and `j/k`-navigable data table on screen without awkward scrolling, and the `"Papel"` light mode works just as well as the default dark terminal. Its replay screen is the clearest of all eight proposals, combining dashed 3-minute champion movement trails, objective markers above/below the gold curve, a readable kill log, and a full 10-player scoreboard (levels, K/D/A, CS, gold, items) above the fold. Loading as a live step log and keyboard shortcuts (`/` to ask, `1–6`, `R`, `T`) make repeated analysis effortless. Minor blemishes are right-edge clipping on the scatter X-axis title (`Ouro...`), a slightly truncated bottom-right credits line on Home, and clipped placeholder text in the 375 px prompt bar.

### O5 · `opus-5-hud` (8.5/10)
O5 nails the League of Legends client feel right away with Cinzel gold headers, cyan hextech frames, a left nav rail that becomes a bottom tab bar on 375 px mobile, and a match-history answer sidebar paired with `GRÁFICO | DADOS` tabs. Turning loading into a matchmaking queue (`Procurando a resposta` + `Sair da fila`) and `RATE_LIMITED` into `Fila bloqueada` fits a CBLOL fan naturally while keeping state feedback clear. In the replay, however, the timeline slider and gold-diff scrubber fall below the 900 px fold on desktop, the overlaid kill feed covers the top-right corner of the Rift minimap, and uPlot's idle scatter legend prints `--` placeholders. On mobile, the hexagonal `PERGUNTAR` button points clip slightly against the frame edges.

### O4 · `opus-4-newspaper` (8.0/10)
O4 has standout pt-BR sports personality—turning the answer into the front-page headline (`O leitor perguntou:` underneath), offering both day and night editions, using a readable waffle chart instead of a hard-to-compare pie, and adding D3 zoom/pan controls plus minute-by-minute `"Lance a lance"` narration in the replay. The downside is vertical overhead: keeping the full newspaper masthead, cadernos bar, and input strip above oversized headlines pushes the waffle labels, half the answer/replay maps, and the replay gold chart below the 900 px fold. On 375 px mobile, the replay header score strip wraps awkwardly onto two lines and the fixed `Fechamento` toggle overlaps bottom-left text.

### O3 · `opus-3-magazine` (7.5/10)
O3 pairs warm paper tones with expressive Fraunces display type, turning the home page into a clean numbered table of contents and answers into feature articles with a striking pull-quote (`429`, `226`) and Chart.js figures. Its scrollytelling `"Reportagem especial"` replay groups multi-kill teamfights into readable prose beats beside a pinned minimap, which is a great idea on paper. In practice, large vertical spacing leaves half the chart or replay map below the fold on desktop, the scroll-driven clock only starts after the user scrolls once and does not auto-scroll beats during playback, it offers no dark theme, and the fixed `Redação` button overlaps mobile content.

### O1 · `opus-1-broadcast` (7.0/10)
O1 looks genuinely like a CBLOL broadcast package, with slanted team-color bars, a lower-third answer card with an amber assumptions ticker, and a crisp spectator score bug flanking full blue/red player cards in the replay. Unfortunately, a CSS rule meant to hide the home subtitle (`.has-result .lead { display: none }`) also hides the `.lead` #1 row and bar, so `Duduhh (429)` and `Nuvem (226)` disappear from both the bar chart and ranking list. In addition, the mobile replay minimap slightly overflows 375 px on the right, the floating `Sala de controle` button overlaps bottom-left copy, and SVG `<title>` hover labels don't serve touch users.

### L1 · `luna-1-swiss` (5.0/10)
L1 achieves a calm, disciplined Swiss grid with clean spacing, a working 375 px layout, and a clear collapsible table, though it moves `"cblolz"` to the small navbar wordmark instead of making it the Home `h1`. Visual fidelity breaks down in the data layers: the `bar` chart drops the 9th and 10th players, the CSS donut repeats blue across 4 of 7 dragons, and `scatter` and `line` render bare shapes with no axes, tick labels, or `rota` legend. In the replay, subtracting `y` inside Leaflet `CRS.Simple` double-flips the Y-axis so minute-24 bot-lane champions appear in the top-right quadrant, the gold line overflows its box, event circles pile over each other, and the scoreboard shows static final stats instead of minute-synced K/D/A and items.

### L3 · `luna-3-notebook` (4.5/10)
L3's Jupyter-inspired `In [01]` cell layout frames question, answer, chart, and collapsible table logically, and Vega-Lite draws legible bar, pie, scatter (with `rota` series colors), and line charts—even if axes are left with raw `x`/`y` titles and no `cblolz` `h1` on Home. Its map views are broken in live rendering: on `answer=map` the red dots sit shifted off the Rift image onto blank background, and on `replay` two offset Rift images overlap while double-flipped coordinates misplace the champions and clip horizontally on 375 px mobile. The replay slider thumb also stays stuck at 0 on `?minute=24`, event pills overlap, the scoreboard stays static at final game stats, and demo states only swap the header status label.

### L2 · `luna-2-chat` (4.0/10)
L2's conversational bubble thread and warm peach palette feel welcoming for mobile users, and its ApexCharts bar and line charts read cleanly with a tidy collapsible table. However, multiple views break visually: the `pie` chart renders completely blank, the 4th example chip overflows both edges of the 375 px mobile viewport, and `scatter` drops the `rota` series grouping. On maps and replay, the fixed 520×390 Konva stage leaves a wide gray strip beside the 390×390 Rift, champion labels overlap in dark text, the slider thumb stays at 0 when loaded at `?minute=24`, event buttons stack unreadably, and the scoreboard shows static final K/D/A with only 3 items.

*(Non-scored technical remark: O1's zero-dependency hand SVG is the cleanest fit for strict CSP and lightweight static delivery at ~30 kB JS gzip, whereas O4's Observable Plot injects `<style>` tags and O2/L2/L3 bundle heavy charting libraries.)*

## Ranking

1. **O2** (`opus-2-terminal`) — 9.0
2. **O5** (`opus-5-hud`) — 8.5
3. **O4** (`opus-4-newspaper`) — 8.0
4. **O3** (`opus-3-magazine`) — 7.5
5. **O1** (`opus-1-broadcast`) — 7.0
6. **L1** (`luna-1-swiss`) — 5.0
7. **L3** (`luna-3-notebook`) — 4.5
8. **L2** (`luna-2-chat`) — 4.0

## Single ideas to combine into the final design

- **From O2 (`opus-2-terminal`)**: Keyboard-first navigation (`/`, `1–6`, `j/k` table rows, replay transport keys), the live loading step log (`gerando SQL… validando… executando…`), and the 3-minute dashed movement trails on the replay minimap.
- **From O5 (`opus-5-hud`)**: The `Gráfico | Dados` tab switch that keeps chart and table one tap apart above the fold, and the queue/lockout metaphor for 10 s loading and `RATE_LIMITED` cooldowns.
- **From O4 (`opus-4-newspaper`)**: Answer-as-headline with the user's question as the deck (`O leitor perguntou:`), the waffle chart option for part-to-whole comparisons, and the readable minute-by-minute prose feed (`Lance a lance`) alongside the map.
- **From O1 (`opus-1-broadcast`)**: The compact spectator score bug + amber assumptions/notes strip so caveats are impossible to miss without crowding the chart.
- **From O3 (`opus-3-magazine`)**: The single hero pull-quote metric (`items[0]`) beside the chart and clean figure captions stating source and axes.
- **From H1 (`hydrogen-1-saas`) & H2 (`hydrogen-2-scoreboard`)**: H1's `⌘K` command palette, light/dark toggle, and interactive zoom/pan minimap + searchable/sortable table; H2's quick event-jump buttons (`FB`, `Arauto`, `Barão`) on the replay transport bar.
