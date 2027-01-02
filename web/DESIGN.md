# DESIGN.md: Gume, the HUD look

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
  late (the winner, "morto") go over what is there.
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
| `--color-panel-raised` / `--color-panel-hover` | The quiet hex button and hovered rows / buttons on hover |
| `--color-field` | Text fields, list tiles |
| `--color-gold-1` | Main text on panels, the answer |
| `--color-gold-2` | Titles, frame corners, labels |
| `--color-gold-3` | Field borders, hover edges |
| `--color-gold-4` / `--color-gold-5` | Frame borders / hairlines next to titles |
| `--color-hex` | Actions, links, focus rings, numbers in lists |
| `--color-hex-wash` / `-fill` | Teal behind a highlighted row / faint edges |
| `--color-ink` / `-2` / `-3` | Body text / secondary / tertiary; all 4.8:1 or more on panels |
| `--color-edge` | Edges of controls and cards (3:1 or more, WCAG 1.4.11) |
| `--color-blue` / `--color-red` | Blue and red side (charts and replay) |
| `--color-ok` / `--color-warn` / `--color-bad` | Server status, waits, errors |

## Type

- **Cinzel** (`--font-display`): the wordmark only. It is all caps by design, so never for
  sentences.
- **Rajdhani** (`--font-ui`): everything else, titles too, 500/600/700.
- Scale: `--text-xs` 13 px (the minimum) to `--text-display`. Section titles are sentence case at
  `--text-lg`, never tracked capitals. Tracked capitals (`--tracking-caps`) only on buttons, the
  status pill and table headers, as in the client.

## Components

- **Frame** (`.frame`): a panel with a 1 px gold border and two gold corner brackets (top-left and
  bottom-right) around the question box at the start and around each answer. The FAQ is a plain box (no
  background, no brackets), so the framed one stands out. Not nested.
- **Hex button** (`.btn-hex`): the one primary action, a solid teal hexagon with dark text; only its edge
  while a conversation's field is empty, or while disabled (grey). Focus draws inside
  the shape (clip-path cuts outlines).
- **Ghost button** (`.btn-ghost`): secondary actions ("Certa", "Errada", "Voltar à resposta"), an
  outlined rectangle with tracked capitals.
- **Section title** (`.section-title`): gold, sentence case, a hairline to the right.
- **Example** (`.example`): a one-line outlined chip that asks its question (a full-width row on phones),
  words only: no drawings and no champion art (user decisions, 2026-12-25 and 26). A small gold word
  after it says what the answer opens, "Gráfico", "Mapa" or "Replay" (at the right on phones). Once the browser has asked
  something, the visitor's own questions ("Suas conversas", at most two lines each) take the
  examples' place (four, then "Ver todas"), with "3 perguntas" in gold when the conversation has more than one and a
  quiet "Apagar histórico" (`.btn-link`), which asks "Apagar tudo?" before it does, on their title's line. A refusal shows the examples inside the
  answer.
- **Conversation** (`#conversation`): one column (`--talk-max`), as in any chat: what the visitor typed in a
  raised box at the right (`.said`), its answer in a frame under it, and the next question below. The box
  for the next one (`.composer`) is stuck to the foot of the screen, one line that grows, with its button
  beside it on phones too. The newest question goes near the top of the screen, with the end of the
  answer before it over it (nothing was lost) and room kept under it. Answers are smaller
  (`--text-answer`) than a page's title, and the wait starts where the answer will, at the left. A
  follow-up's answer starts with "Entendi como: …", the question in full.
- **FAQ**: opening an item only moves the ones below it (never spread the items to fill the box).
- **Answer list** (`.answer-list`): name on the left, number in teal on the right, never broken in
  two. Short names sit side by side; if any is long or has a detail ("TitaN — INTZ x RED Canids"),
  every item takes the whole width, with the detail in a smaller line under the name. Three or more
  amounts that match the rows are a bar chart instead (`chart/from-list.ts`).
- **Data table** (`.data-table`): gold headers, numbers right-aligned with the same decimals,
  scrolls inside its box (never widens the page), ten rows before "Mostrar todas". When a row is a
  game, small squares tell the blue and the red team. On phones a wide row is a card (`.cards`): the
  two teams, the replay button at the right, then each value with its name.
- **Chart / data tabs** (`.tabs`): when the answer has a chart, "Gráfico de …" and "Dados (N)" are
  tabs (arrows, Home, End); the selected one is underlined in teal. The chart replaces the answer
  list (same rows); the table is always one tab away.
- **Replay button** (`.btn-replay`): opens a game's replay. Outlined in teal, tracked capitals: under
  the answer when it is about one game ("Assistir ao jogo", "Assistir ao lance (m:ss)", with the
  game's name beside it), or a "Replay" column of the table when each row is a game (button and game's name).
- **Share** (`ShareButton.vue`): a quiet `.btn-link` at the foot of each answer, beside "Certa/Errada", and at the right of the
  replay's head; its own words say what happened ("Link copiado"). The link itself shows only if it cannot be copied.
- **Replay** (`replay/`, Vue, PixiJS map + uPlot gold chart): the score bar, both rosters with
  Data Dragon icons, the map, the controls (play, previous/next event, minute slider, speed, the
  YouTube link) and the gold lead with objective markers. It has its own screen
  (`#replay-screen`, up to `--replay-max` wide) in place of the page, so it never scrolls
  sideways; it opens on the click, with the wait inside it, and "Voltar à resposta" brings the
  page back where it was, focus on the button that opened it. Beside the map, "Abates" and
  "Eventos" are tabs of the same list (`EventList.vue`): newest first under "Agora · m:ss", what
  is to come behind "Ver próximos". Each event is one line, its thick edge on the left for the blue
  side and on the right for the red. "Itens" and "Draft" are two more tabs there: the draft's picks
  keep the same edges, numbered in order, with the bans in grey over each phase; all ten fit beside
  the map, one line each.
  On the gold chart objectives are badges ringed in the side's color, neighbors of a kind one badge
  with a count, and kills are ticks; the handle sits on the line. It is the slider on desktops; the
  controls have their own below 1280 px, with a tick for each play. Each team's name is in the
  corner where it leads. On phones the gold chart ("Ouro") and the players ("Jogadores") are two
  more tabs under the map, and the chart keeps only the big objectives and says where the others are.
  Player cards and event rows have no border, only the side's stripe.
  The score bar marks the winner from the start (a gold "Vitória" tag by the name) and counts
  only the objectives the game had: grubs, Atakhan and the herald come and go with the years.
- **Event icons** (`replay/event-icons.ts`, `replay/icons/`): League's minimap icons, in their own
  colors, the same in the score bar, on the gold chart, in its legend, in the feed and in the event
  list; the plain dragon when the element is unknown. Kills are the client's crossed swords, and ticks on the
  chart.
- **Chart** (`AnswerChart.vue`, Chart.js): flat teal bars and lines with a faint wash under a single line,
  the bar the answer names first in full teal and the others muted, every value printed on bars, scatter points named beside them where there is room, series told apart by shape as well as color,
  the pie with its slices named (a legend when they are many or small). An axis shows as many
  decimals on every label. Bars lie down on phones, with long names or above 10 of
  them. Tooltips on hover, tap and the arrow keys; never drag-to-zoom.
  "Baixar imagem" saves a PNG card: the question as the title, what is plotted, the chart drawn
  again at 1200 px (the same on any screen), its legend and the source credit.
- **Heat map** (`HeatMap.vue`, canvas): where the plays of an answer happened, over the replay's map
  dimmed. Flat bands of one hue, dark amber to cream (the map is blue and green, and the sides are
  blue and red, so neither can be a band), with "Menos/Mais" and the total under it. The bases are
  named in their side's color. Beside it (under it on phones) the nine regions, ranked, each with its count, its
  share and a bar: the numbers are never only in the color. Pointing at or tapping the map counts the plays
  around that spot. Its tab is "Mapa de calor" ("Mapa" on phones), and it saves the same PNG card.
- **States** (`.result-state`): centered; a spinning ring while waiting (stops with reduced motion),
  a title, the timer in teal (amber when it is a wait the API asked for).
- **Status pill** (`.status-badge`): a tracked label and, at the edge, a dot (so it never moves); the dot pulses while connecting.

## Layout

- Content up to `--content-max`. From 1100 px, the start is the question beside the FAQ
  (`--side-width`). A conversation takes their place, in its own column.
- In a conversation, the top bar has the way back in its left corner, where the replay has its own
  ("Voltar ao início"; "Voltar" on phones), and "Nova conversa", without a frame, as the composer is the one boxed action, at the right edge, after the status (whose label changes width). The wordmark
  moves to the middle, or leaves below 1100 px, and goes to the start too.
- `/sobre` is one reading column (`--about-max`), sections apart by their titles, no frames; the
  replay's picture alone takes the content's width, to be read. Its hex button leads to the question box. The home's top bar links to it, to `/conectar` and to GitHub (on phones these
  two are only in the footer); in a conversation those links leave.
- `/conectar` and `/privacidade` (and `/connect`, `/privacy`) are the same column, text only. The hex
  button of `/conectar` opens Claude with the connector filled in, with a link to ChatGPT's steps beside it. The
  questions to ask an assistant are lines with a hairline under each, not chips, as nothing happens on a
  tap there. What is to be copied (the address, a command) is a code box that one click selects.
- The replay has no top bar: the way back, the game's name and the wordmark share one line.
- One column below 1100 px; 44 px targets (`--target-min`) below 760 px.
- Spacing from `--space-1` (4 px) to `--space-8` (64 px); related things closer than unrelated.

## Accessibility

- Visible focus everywhere (teal ring, inside the hex button).
- Contrast: text 4.8:1 or more, control edges 3:1 or more.
- `prefers-reduced-motion` stops the ring and the status pulse.
- A `role="status"` line, there from the start, reads a new answer out; errors are `role="alert"`.
