# DESIGN.md: cblolz, the HUD look

The site looks like the League of Legends client's own panels: dark navy surfaces, thin gold frames
with corner brackets, gold titles and one teal action color. It was chosen among ten prototypes
(user decision 2026-12-16; they are in git history) and refined through reviews. Every value
lives in `src/styles/tokens.css`; `src/styles/main.css` uses only tokens.

## Principles

- **Flat.** No gradients, glows or blurred shadows (user request). Depth comes from frames and
  borders, not light.
- **One action color.** Teal (`--color-hex`) means "do this": the ask button, links, focus. Gold is
  for titles, frames and labels; never for actions.
- **The answer first.** In a result, the answer leads; assumptions, notes and the rows follow.
- **Nothing moves by itself.** Hovering changes colors, never sizes, borders or line heights. What
  changes while a game plays, loads or is typed has its room from the start: fixed columns and
  heights, one line with an ellipsis, one grid cell for texts that take turns, `Digits.vue` for changing
  numbers (Rajdhani has no tabular figures, so `tabular-nums` does nothing with it). Things that appear
  late (the winner, "morto", the event list beside the map) go over what is there.
- **Dark only.** The look is the game client's; there is no light theme.
- **Text from the API is text.** Views are Vue templates, which escape every value, and the chart is a
  canvas; never `v-html`, `innerHTML` or static inline styles (CSP).
- **Icons are pictures, never text glyphs** (user decision): League's own for what is in the game,
  SVG paths (`ControlIcon.vue`) for controls.

## Color

| Token | Use |
|---|---|
| `--color-void` | Page background |
| `--color-panel` | Panels (frames), table headers |
| `--color-panel-raised` / `--color-panel-hover` | The hex button at rest / on hover |
| `--color-field` | Text fields, list tiles |
| `--color-gold-1` | Main text on panels, the answer |
| `--color-gold-2` | Titles, frame corners, labels |
| `--color-gold-3` | Field borders, hover edges |
| `--color-gold-4` / `--color-gold-5` | Frame borders / hairlines next to titles |
| `--color-hex` | Actions, links, focus rings, numbers in lists |
| `--color-ink` / `-2` / `-3` | Body text / secondary / tertiary; all 4.8:1 or more on panels |
| `--color-edge` | Edges of controls and cards (3:1 or more, WCAG 1.4.11) |
| `--color-blue` / `--color-red` | Blue and red side (charts and replay) |
| `--color-ok` / `--color-warn` / `--color-bad` | Server status, waits, errors |

## Type

- **Cinzel** (`--font-display`): the wordmark and state titles ("Procurando a resposta"). It is
  all caps by design, so never for long sentences.
- **Rajdhani** (`--font-ui`): everything else, 500/600/700.
- Scale: `--text-xs` 13 px (the minimum) to `--text-display`. Section titles are sentence case at
  `--text-lg`, never tracked capitals. Tracked capitals (`--tracking-caps`) only on buttons, the
  status pill and table headers, as in the client.

## Components

- **Frame** (`.frame`): a panel with a 1 px gold border and two gold corner brackets (top-left and
  bottom-right). One per area: hero, result, FAQ. Frames are not nested.
- **Hex button** (`.btn-hex`): the one primary action, a teal-edged hexagon. Focus draws inside the
  shape (clip-path cuts outlines).
- **Ghost button** (`.btn-ghost`): secondary actions ("Certa", "Errada", "Voltar à resposta"), an
  outlined rectangle with tracked capitals.
- **Section title** (`.section-title`, `.result-label`): gold, sentence case, a hairline to the right.
- **Example** (`.example`): an outlined card that asks its question. Once the browser has asked
  something, the visitor's own questions ("Suas perguntas", at most two lines each) take the
  examples' place, with a quiet "Apagar" (`.btn-link`) under them.
- **Answer list** (`.answer-list`): name on the left, number in teal on the right, never broken in
  two. Short names sit side by side; if any is long or has a detail ("TitaN — INTZ x RED Canids"),
  every item takes the whole width, with the detail in a smaller line under the name.
- **Data table** (`.data-table`): sticky gold headers, numbers right-aligned and tabular, scrolls
  inside its box (never widens the page).
- **Chart / data tabs** (`.tabs`): when the answer has a chart, "Gráfico de …" and "Dados (N)" are
  tabs (arrows, Home, End); the selected one is underlined in teal. The chart replaces the answer
  list (same rows); the table is always one tab away.
- **Replay button** (`.btn-replay`): opens a game's replay. Outlined in teal, tracked capitals: under
  the answer when it is about one game ("Assistir ao jogo", "Assistir ao lance (m:ss)", with the
  game's name beside it), or a "Replay" column of the table when each row is a game (button and game's name).
- **Replay** (`replay/`, Vue, PixiJS map + uPlot gold chart): the score bar, both rosters with
  Data Dragon icons, the map, the controls (play, previous/next event, minute slider, speed, the
  YouTube link) and the gold lead with objective markers. It has its own screen
  (`#replay-screen`, up to `--replay-max` wide) in place of the page, so it never scrolls
  sideways; it opens on the click, with the wait inside it, and "Voltar à resposta" brings the
  page back where it was, focus on the button that opened it. Each kill in the feed is one line, its
  thick edge on the left for the blue side and on the right for the red.
  The score bar marks the winner from the start (a gold "Vitória" tag under the name) and counts
  only the objectives the game had: grubs, Atakhan and the herald come and go with the years.
- **Event icons** (`replay/event-icons.ts`, `replay/icons/`): League's minimap icons, in their own
  colors, the same in the score bar, on the gold chart, in its legend, in the feed and in the event
  list; the plain dragon when the element is unknown. Kills are the client's crossed swords: gold on
  the page, the killer's side color on the chart.
- **Chart** (`AnswerChart.vue`, Chart.js): flat teal bars and lines with a faint wash under a single line,
  every value printed on bars, scatter series told apart by shape as well as color, the pie
  with a legend that lists every value. Bars lie down on phones, with long names or above 12 of
  them. Tooltips on hover, tap and the arrow keys; never drag-to-zoom.
  "Baixar imagem" saves a PNG card: the question as the title, what is plotted, the chart drawn
  again at 1200 px (the same on any screen), its legend and the source credit.
- **States** (`.result-state`): centered; a spinning ring while waiting (stops with reduced motion),
  a Cinzel title, the timer in teal (amber when it is a wait the API asked for).
- **Status pill** (`.status-badge`): a tracked label and, at the edge, a dot (so it never moves); the dot pulses while connecting.

## Layout

- Content up to `--content-max`, side column `--side-width` from 1100 px: hero and result on the
  left, the FAQ sticky on the right.
- One column below 1100 px; 44 px targets (`--target-min`) below 760 px.
- Spacing from `--space-1` (4 px) to `--space-8` (64 px); related things closer than unrelated.

## Accessibility

- Visible focus everywhere (teal ring, inside the hex button).
- Contrast: text 4.8:1 or more, control edges 3:1 or more.
- `prefers-reduced-motion` stops the ring and the status pulse.
- The answer region is `aria-live="polite"`; errors are `role="alert"`.
