# Opus scores (visuals, UI and UX only)

Each proposal was run locally (ports 5301–5305) and captured in Firefox through WebDriver BiDi at
1440×900 and 375×812, for the home page, all six answers, the replay at minute 20 and, where a URL
exists, the loading, 429 and asleep states. Screenshots are in `scores/opus-shots/<Id>/`.

| Id | Score /10 | Best thing | Worst thing |
|----|-----------|------------|-------------|
| L1 luna-1-swiss | 4.5 | Strong Swiss hero type and a calm bar chart with direct labels plus an "Em destaque" ranked list | Charts without axes (line and scatter can't be read), and the replay's gold line runs out of its column at 1440 and 375 |
| L2 luna-2-chat | 5 | Warm, friendly chat bubble with a soft palette. The answer card (text, highlights, chart, "Ver dados") reads well on a phone | The replay map is cropped and letterboxed, champions sit stacked at minute 0, and the slider doesn't follow `?minute=` |
| L3 luna-3-notebook | 3 | The "In [01] / » pergunta" cell framing is a clear question → result idea | The replay map is broken (two overlapping map images, champions off the map), the answer map's points fall outside the image, and the page scrolls sideways at 375 |
| H1 hydrogen-1-saas | 8 | The most complete and usable replay: transport bar, a zoomable map with named rings, a gold chart with objective markers above and below the line, a kill feed with assists and a per-minute scoreboard | Generic indigo SaaS look with nothing CBLOL or LoL about it. The answer chart uses cyan and indigo rather than team colors |
| H2 hydrogen-2-scoreboard | 8.5 | The arena scoreboard header (blue FURIA, red LØS, amber clock "20:00 / 35:23", objective jump buttons "FB 7m · Arauto 15m · Barão 26m") feels like a CBLOL broadcast | Dark only, and some text is small and low contrast. On the minimap the champions are square portraits without team rings, and at 375 the item icons wrap untidily |

## L1 — luna-1-swiss (4.5)

The home page has real typographic presence ("splits, playoffs e promoções." set very large), and the
bar answer is the cleanest of the Luna three: thin bars with value labels next to a ranked side list.
The rest doesn't hold up. The line and scatter charts have no axes or gridlines, so the numbers
can't be read off them. "Em destaque" and "Premissas" show as empty headings on several answers. The
answer map sits off-center in a grey box, with its points clustered near the bases, which looks wrong
for "rota inferior e selva". The pie repeats blues. In the replay, the gold line overflows its
column, event markers sit on top of each other, the feed mixes English ("turret plate", "tower") with
Portuguese, and the scoreboard wraps raggedly. The `h1` is the tagline, not "cblolz", and the FAQ
is a single line.

## L2 — luna-2-chat (5)

The conversational framing suits a fan asking questions on a phone: a question bubble on the right,
then an answer card with a kicker, headline, highlights, an ApexCharts chart with proper axes, and a
"Ver dados · N linhas" disclosure. The bar and scatter charts are readable. The no-chart answer is a
big empty grey box saying "Resposta direta · sem gráfico", which wastes space. The answer map is
legible (labels per point), but the image is cropped and has a grey filler strip. The replay is the
weakest part: the map doesn't fit its card, all ten champions stack in a corner at minute 0, the
gold line has no axis and its markers collide, and the slider stays at 0 when the page opens at
minute 20. The `h1` is "O que você quer descobrir?" instead of "cblolz".

## L3 — luna-3-notebook (3)

The notebook cell idea fits "analyst in your pocket", and the bar and line charts have real axes,
although they are labeled "x"/"y" and the bar labels are rotated vertically. Too much is visibly
broken to score higher. The replay draws two offset copies of the minimap with champions outside
both. The answer map's points run off the image into an empty frame. The gold chart paints both
sides red and shows English Vega legends ("team", "type", "baron"). The mobile layout overflows to
about 584 px. A good concept that isn't working yet.

## H1 — hydrogen-1-saas (8)

The most polished and complete UX of the five. The `h1` "cblolz" and subtitle sit in a card. The
textarea has a 0/500 counter. Example chips, sample-answer and state toggles sit in one strip, and
the FAQ is an accordion with real questions. Answers show a "Respondido · 10 linhas · Barras"
header, ranked item tiles, an assumption chip, then the chart and a sortable, filterable table side
by side. The loading state has elapsed time and a progress bar, and the theme toggle works. The
replay is excellent: play, step, reset, speed buttons and a wide slider. The minimap is zoomable,
with name tags and team rings. The gold chart has objective markers above and below the line, an
event-type filter and a cursor line. The kill feed shows assists and a First Blood badge, and the
scoreboard shows level, K/D/A, CS and gold at the selected minute. It loses points for personality:
it could be any analytics product. The Riot notice is in English, and on mobile the item icons are
cut off in the scoreboard.

## H2 — hydrogen-2-scoreboard (8.5)

It has the same complete structure as H1 (it shares the information architecture: answer header,
item tiles, chart plus table, accordion FAQ, the same replay pieces) but dressed as a stadium
scoreboard that a CBLOL fan will recognize. Amber LED type, cyan for blue side and crimson for red
side carry meaning, the "CH-01…CH-04" example channels are a fun touch, and the replay header is
the best single screen in the round. The 429 state ("AGUARDE 42 S" on the button, "Tente de novo em
42 s") is clear. Weak spots: dark only, small grey mono text that may fail contrast, square champion
portraits on the map with no team ring, and a cramped scoreboard on phones.

## Ranking

1. **H2 hydrogen-2-scoreboard** (8.5)
2. **H1 hydrogen-1-saas** (8)
3. **L2 luna-2-chat** (5)
4. **L1 luna-1-swiss** (4.5)
5. **L3 luna-3-notebook** (3)

## Ideas to combine into the final design

- **Replay header from H2**: two team panels in side colors around a central clock (current/total)
  with the gold lead under it, plus objective jump buttons ("FB 7m", "Arauto 15m", "Barão 26m").
- **Replay controls and scoreboard from H1**: play, ±1 min, reset and speed buttons, a zoomable map
  with named team-color rings, a per-minute scoreboard (level, K/D/A, CS, gold), and a kill feed
  with assists and a First Blood badge.
- **Gold chart from H1/H2**: lead line with a filled deficit, a cursor at the selected minute,
  objective markers above for one side and below for the other, a legend in Portuguese, and a click
  that seeks to the minute.
- **Answer layout from H1/H2**: a "N linhas · tipo" header, the answer sentence, ranked item tiles
  with the leader highlighted in the chart, assumptions as a chip, then chart and table side by side
  (the table sortable).
- **Conversational answer card from L2** for the 375 px layout: the question bubble above the card,
  with the table behind a "Ver dados · N linhas" disclosure.
- **Clear 429 state from H2**: the countdown on the disabled button and in the message.
- **Big typographic hero from L1**, kept to the `h1` "cblolz" with the line under it, as a lighter
  counterweight if the final look has both light and dark modes.
- For the no-chart answer, do **not** copy L2's or L3's empty placeholder box: the answer text and
  item tiles should simply take the space.

*Separate remark (not scored):* L2, L3, H1 and H2 all depend on heavy chart libraries that inject
inline styles. That is a production concern for the chosen look, not a visual one.
