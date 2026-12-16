// Spectator mode: PixiJS map in the middle, rosters on the sides, kill feed beside the map and a
// uPlot gold timeline at the bottom that doubles as the scrubber.
import { LitElement, css, html, nothing, unsafeCSS } from 'lit';
import uPlot from 'uplot';
import uplotCss from 'uplot/dist/uPlot.min.css?inline';
import { bluePlayers, blueTeamId, championImage, game, itemImage, itemName, playerByNick, redPlayers, sideOfTeam } from './core/fixtures';
import { clock, dragonNames, eventLabel, num, roleNames, signedK } from './core/format';
import { duration, goldDiff, goldDiffAt, itemsAt, kdaAt, killsUntil, markerEvents, playersAt, tallyAt } from './core/replay';
import type { Player } from './core/types';
import { PixiRift } from './rift';

/** Gold chart height: small enough that the whole replay fits a 900 px tall screen. */
const GOLD_HEIGHT = 130;

const DRAGON: Record<string, string> = { Mountain: '#c08a4a', Cloud: '#b9d8f0', Infernal: '#ff6a2f', Ocean: '#2fb5ff', Hextech: '#4fe0d0', Chemtech: '#8ad13b', Elder: '#c9b6ff' };

export class CzReplay extends LitElement {
  static override properties = { t: { type: Number }, playing: { state: true }, speed: { state: true } };
  declare t: number;
  declare playing: boolean;
  declare speed: number;
  private rift: PixiRift | null = null;
  private gold: uPlot | null = null;
  private raf = 0;
  private last = 0;
  private ro: ResizeObserver | null = null;

  static override styles = [
    unsafeCSS(uplotCss),
    css`
      :host {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto auto auto;
        gap: 12px;
      }
      /* Desktop: the replay fills the screen below the top bar, so map, rosters, feed and
         timeline are all visible at once (1440x900 and up). */
      @media (min-width: 1100px) and (min-height: 700px) {
        :host {
          grid-template-rows: auto minmax(0, 1fr) auto;
          height: calc(100dvh - 92px);
        }
      }
      /* Score bar in team colors: each half is tinted and underlined with its side's color. */
      .hud-top {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
        align-items: stretch;
        border: 1px solid var(--gold-4);
        border-bottom-color: var(--gold-3);
        background: #010a13;
      }
      .team {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 10px 18px;
        font: 700 22px/1 var(--display);
        letter-spacing: 0.04em;
        color: var(--gold-1);
      }
      .team.blue {
        justify-content: flex-end;
        background: linear-gradient(90deg, #3aa0ff0d, #3aa0ff40);
        box-shadow: inset 0 -3px 0 var(--blue);
      }
      .team.red {
        background: linear-gradient(90deg, #ff465540, #ff46550d);
        box-shadow: inset 0 -3px 0 var(--red);
      }
      .team .name {
        padding: 4px 10px;
        color: #fff;
        text-shadow: 0 0 10px #0008;
      }
      .team.blue .name {
        background: var(--blue);
        color: var(--void);
      }
      .team.red .name {
        background: var(--red);
        color: var(--void);
      }
      .stat {
        font: 600 15px/1 var(--ui);
        color: var(--ink-2);
        white-space: nowrap;
      }
      .drakes {
        display: inline-flex;
        gap: 3px;
      }
      .drk {
        width: 9px;
        height: 9px;
        transform: rotate(45deg);
        display: inline-block;
      }
      ${unsafeCSS(Object.entries(DRAGON).map(([k, c]) => `.d-${k}{background:${c};box-shadow:0 0 6px ${c}}`).join(''))}
      .center {
        text-align: center;
        padding: 8px 22px;
        background: linear-gradient(180deg, #091428, #010a13);
        border-inline: 1px solid var(--gold-4);
      }
      .kills {
        font: 700 34px/1 var(--ui);
        color: var(--gold-1);
        letter-spacing: 0.06em;
      }
      .kills .b {
        color: var(--blue);
      }
      .kills .r {
        color: var(--red);
      }
      .clock {
        font: 700 18px/1 var(--ui);
        color: var(--hex);
        text-shadow: 0 0 8px var(--hex-glow);
      }
      .lead {
        font: 600 12px/1.4 var(--ui);
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: var(--ink-2);
      }
      .arena {
        display: grid;
        gap: 12px;
        grid-template-columns: minmax(0, 1fr);
        min-height: 0;
      }
      @media (min-width: 1100px) {
        .arena {
          grid-template-columns: 250px minmax(0, 1fr) 250px;
        }
      }
      @media (max-width: 1099px) {
        .stage {
          order: -1;
        }
        .roster {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
        }
        .hud-top .stat {
          display: none;
        }
        .team {
          font-size: 16px;
          padding: 8px;
          gap: 8px;
        }
        .center {
          padding: 6px 10px;
        }
        .kills {
          font-size: 26px;
        }
      }
      /* Phones: names only in the score bar; dragons stay in the rosters' place below. */
      @media (max-width: 480px) {
        .team .drakes {
          display: none;
        }
        .team .name {
          padding: 3px 6px;
        }
      }
      .roster {
        display: grid;
        gap: 6px;
        align-content: start;
      }
      .card {
        display: grid;
        grid-template-columns: 48px 1fr;
        gap: 4px 10px;
        padding: 6px 8px;
        background: var(--panel);
        border: 1px solid var(--line-2);
        border-left: 3px solid var(--blue);
      }
      .roster.red .card {
        border-left-color: var(--red);
      }
      .card.dead {
        opacity: 0.45;
        filter: grayscale(0.8);
      }
      .face {
        position: relative;
        grid-row: span 2;
      }
      .face img {
        width: 48px;
        height: 48px;
        display: block;
        border: 1px solid var(--gold-4);
      }
      .lvl {
        position: absolute;
        bottom: -4px;
        right: -4px;
        background: var(--void);
        border: 1px solid var(--gold-3);
        color: var(--gold-1);
        font: 700 11px/1 var(--ui);
        padding: 2px 3px;
      }
      .nm {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font: 700 16px/1.1 var(--ui);
      }
      .nm small {
        color: var(--ink-3);
        font-weight: 600;
      }
      .kda {
        color: var(--gold-1);
        font-variant-numeric: tabular-nums;
      }
      .its {
        display: flex;
        gap: 2px;
        align-items: center;
        min-height: 22px;
      }
      .its img {
        width: 22px;
        height: 22px;
        border: 1px solid var(--gold-5);
      }
      .its .cs {
        margin-left: auto;
        font: 600 12px var(--ui);
        color: var(--ink-3);
      }
      /* Map and kill feed side by side: the feed never covers the map. */
      .stage {
        display: grid;
        gap: 10px;
        grid-template-columns: 1fr;
        justify-items: center;
        min-height: 0;
      }
      .map {
        width: 100%;
        max-width: 720px;
        aspect-ratio: 1;
        border: 1px solid var(--gold-4);
        box-shadow:
          0 0 0 1px #010a13,
          0 0 30px #0ac8b933;
        background: #000;
        box-sizing: border-box;
      }
      @media (min-width: 1100px) {
        .stage {
          grid-template-columns: minmax(0, auto) 210px;
          grid-template-rows: minmax(0, 1fr);
          justify-content: center;
          justify-items: stretch;
        }
        .map {
          max-width: none;
        }
      }
      @media (min-width: 1100px) and (min-height: 700px) {
        .map {
          width: auto;
          height: 100%;
        }
      }
      .feed {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 4px;
        align-content: start;
        width: 100%;
        min-height: 0;
        overflow: hidden;
      }
      .feed-col {
        display: flex;
        flex-direction: column;
        width: 100%;
        min-height: 0;
        overflow: hidden;
      }
      .feed-title {
        font: 700 12px/1 var(--ui);
        letter-spacing: 0.16em;
        text-transform: uppercase;
        color: var(--gold-2);
        margin: 0 0 4px;
      }
      .feed .none {
        color: var(--ink-3);
        font: 600 13px var(--ui);
        background: none;
        border: 0;
      }
      .feed li {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px 6px;
        padding: 4px 8px;
        font: 600 13px/1 var(--ui);
        background: #010a13dd;
        border: 1px solid var(--line-2);
        border-right: 3px solid var(--blue);
        animation: in 0.3s ease-out;
      }
      .feed li.red {
        border-right-color: var(--red);
      }
      .feed img {
        width: 22px;
        height: 22px;
      }
      .feed .x {
        color: var(--gold-2);
      }
      .feed .when {
        color: var(--ink-3);
        font-variant-numeric: tabular-nums;
      }
      @media (max-width: 1099px) {
        .feed li:nth-child(n + 5) {
          display: none;
        }
      }
      @keyframes in {
        from {
          transform: translateX(20px);
          opacity: 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .feed li {
          animation: none;
        }
      }
      .timeline {
        background: var(--panel);
        border: 1px solid var(--gold-4);
        padding: 8px 10px 4px;
      }
      .bar {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-bottom: 6px;
      }
      button {
        font: 700 14px/1 var(--ui);
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: var(--gold-1);
        background: linear-gradient(180deg, #1e2328, #010a13);
        border: 1px solid var(--gold-3);
        padding: 8px 14px;
        cursor: pointer;
      }
      button:hover {
        box-shadow: 0 0 12px var(--gold-4);
      }
      button[aria-pressed='true'] {
        border-color: var(--hex);
        color: var(--hex);
      }
      .play {
        min-width: 7em;
        border-color: var(--hex);
        box-shadow: inset 0 0 12px #0ac8b944;
      }
      input[type='range'] {
        flex: 1;
        min-width: 0;
        accent-color: var(--hex);
      }
      /* Phones: play and speeds on one row, the slider full width below (they overflowed). */
      @media (max-width: 760px) {
        .bar {
          flex-wrap: wrap;
        }
        .play {
          flex: 1;
        }
        input[type='range'] {
          order: 1;
          flex-basis: 100%;
          height: 28px;
        }
      }
      .gold {
        width: 100%;
        cursor: crosshair;
      }
      .legend {
        font: 600 12px/1.4 var(--ui);
        color: var(--ink-3);
        letter-spacing: 0.04em;
        margin: 4px 0 2px;
      }
      :focus-visible {
        outline: 2px solid var(--hex);
        outline-offset: 2px;
      }
    `,
  ];

  constructor() {
    super();
    this.t = 24 * 60;
    this.playing = false;
    this.speed = 30;
  }

  private card(p: Player, k: { k: number; d: number; a: number }, at: { level: number; cs: number; dead: boolean }) {
    return html`<article class="card ${at.dead ? 'dead' : ''}">
      <span class="face"><img src=${championImage(p.ddragon_key) ?? ''} alt=${p.champion} /><span class="lvl">${at.level}</span></span>
      <span class="nm"><span>${p.nickname} <small>${roleNames[p.role] ?? p.role}</small></span><span class="kda">${k.k}/${k.d}/${k.a}</span></span>
      <span class="its">${itemsAt(p, this.t).map((id) => html`<img src=${itemImage(id) ?? ''} alt=${itemName(id)} title=${itemName(id)} />`)}<span class="cs">${at.cs} CS</span></span>
    </article>`;
  }

  override render() {
    const t = this.t;
    const tally = tallyAt(t);
    const kda = kdaAt(t);
    const at = new Map(playersAt(t).map((x) => [x.player.nickname, x]));
    const diff = goldDiffAt(t);
    const feed = killsUntil(t).slice(-8).reverse();
    const drakes = (l: string[]) => html`<span class="drakes">${l.map((d) => html`<span class="drk d-${d}" title=${dragonNames[d] ?? d}></span>`)}</span>`;
    return html`
      <div class="hud-top" role="group" aria-label="Placar">
        <div class="team blue">
          <span class="stat">${num(tally.blue.gold)} ouro · ${tally.blue.towers} torres</span>${drakes(tally.blue.dragons)}<span class="name">${game.blue_team}</span>
        </div>
        <div class="center">
          <div class="kills"><span class="b">${tally.blue.kills}</span> ⚔ <span class="r">${tally.red.kills}</span></div>
          <div class="clock">${clock(t)}</div>
          <div class="lead">${diff === 0 ? 'ouro igual' : `${diff > 0 ? game.blue_team : game.red_team} ${signedK(Math.abs(diff))}`}</div>
        </div>
        <div class="team red">
          <span class="name">${game.red_team}</span>${drakes(tally.red.dragons)}<span class="stat">${tally.red.towers} torres · ${num(tally.red.gold)} ouro</span>
        </div>
      </div>
      <div class="arena">
        <section class="roster blue" aria-label=${game.blue_team}>${bluePlayers.map((p) => this.card(p, kda.get(p.nickname)!, at.get(p.nickname)!))}</section>
        <div class="stage">
          <div class="map" aria-label="Mapa com as posições dos campeões"></div>
          <div class="feed-col">
            <p class="feed-title" id="feed-title">Abates</p>
            <ol class="feed" aria-live="polite" aria-labelledby="feed-title">
              ${feed.length === 0 ? html`<li class="none">Nenhum abate ainda.</li>` : nothing}
              ${feed.map((e) => {
                const k = e.killer ? playerByNick.get(e.killer) : undefined;
                const v = e.victim ? playerByNick.get(e.victim) : undefined;
                return html`<li class=${sideOfTeam(e.team_id)}>
                  <span class="when">${clock(e.t)}</span> ${k ? html`<img src=${championImage(k.ddragon_key) ?? ''} alt="" />` : ''}${e.killer ?? '—'}
                  <span class="x">⚔</span> ${v ? html`<img src=${championImage(v.ddragon_key) ?? ''} alt="" />` : ''}${e.victim ?? ''}
                </li>`;
              })}
            </ol>
          </div>
        </div>
        <section class="roster red" aria-label=${game.red_team}>${redPlayers.map((p) => this.card(p, kda.get(p.nickname)!, at.get(p.nickname)!))}</section>
      </div>
      <div class="timeline">
        <div class="bar">
          <button class="play" @click=${this.toggle} aria-label=${this.playing ? 'Pausar' : 'Reproduzir'}>${this.playing ? '❚❚ Pausar' : '▶ Assistir'}</button>
          <input type="range" min="0" max=${duration} step="1" .value=${String(Math.round(t))} @input=${this.onSlide} aria-label="Minuto da partida" />
          ${[10, 30, 60].map((s) => html`<button aria-pressed=${String(this.speed === s)} @click=${() => (this.speed = s)}>${s}×</button>`)}
        </div>
        <div class="gold" role="img" aria-label="Diferença de ouro por minuto com objetivos; clique para ir ao minuto"></div>
        <p class="legend">Acima: ${game.blue_team} na frente · abaixo: ${game.red_team} · ◆ dragão · ● larva · ⬢ arauto · ■ barão · ▲ torre · ✦ inibidor · ✕ abate</p>
      </div>
    `;
  }

  protected override firstUpdated(): void {
    const mapHost = this.renderRoot.querySelector<HTMLElement>('.map')!;
    this.rift = new PixiRift(mapHost);
    void this.rift.ready.then(() => this.paintMap());
    const goldHost = this.renderRoot.querySelector<HTMLElement>('.gold')!;
    this.gold = this.makeGold(goldHost);
    this.ro = new ResizeObserver(() => this.gold?.setSize({ width: goldHost.clientWidth, height: GOLD_HEIGHT }));
    this.ro.observe(goldHost);
  }

  protected override updated(): void {
    this.paintMap();
    this.gold?.redraw(false, false);
  }

  private paintMap(): void {
    this.rift?.frame(playersAt(this.t), markerEvents, this.t);
  }

  private makeGold(host: HTMLElement): uPlot {
    const mins = goldDiff.map((d) => Math.min(d.minute, duration / 60));
    const pos = goldDiff.map((d) => Math.max(0, d.diff));
    const neg = goldDiff.map((d) => Math.min(0, d.diff));
    const max = Math.max(...goldDiff.map((d) => Math.abs(d.diff)));
    const glyph = (ctx: CanvasRenderingContext2D, type: string, x: number, y: number, r: number) => {
      ctx.beginPath();
      if (type === 'kill') {
        ctx.moveTo(x - r, y - r);
        ctx.lineTo(x + r, y + r);
        ctx.moveTo(x + r, y - r);
        ctx.lineTo(x - r, y + r);
        ctx.stroke();
        return;
      }
      if (type === 'dragon') ctx.moveTo(x, y - r), ctx.lineTo(x + r, y), ctx.lineTo(x, y + r), ctx.lineTo(x - r, y);
      else if (type === 'void_grub') ctx.arc(x, y, r * 0.8, 0, Math.PI * 2);
      else if (type === 'baron') ctx.rect(x - r, y - r, r * 2, r * 2);
      else if (type === 'tower') ctx.moveTo(x, y - r), ctx.lineTo(x + r, y + r), ctx.lineTo(x - r, y + r);
      else for (let i = 0; i < 6; i++) ctx.lineTo(x + r * Math.cos((i * Math.PI) / 3), y + r * Math.sin((i * Math.PI) / 3));
      ctx.closePath();
      ctx.fill();
    };
    const opts: uPlot.Options = {
      width: Math.max(300, host.clientWidth),
      height: GOLD_HEIGHT,
      legend: { show: false },
      cursor: { y: false, points: { show: false } },
      scales: { x: { time: false, range: [0, duration / 60] }, y: { range: [-max * 1.3, max * 1.3] } },
      axes: [
        { stroke: '#a09b8c', grid: { stroke: '#1e2328' }, ticks: { stroke: '#3c3c41' }, values: (_u, s) => s.map((v) => `${v}'`), font: '12px Rajdhani', incrs: [5] },
        { stroke: '#a09b8c', grid: { stroke: '#1e2328' }, ticks: { stroke: '#3c3c41' }, values: (_u, s) => s.map((v) => (Math.abs(v) > max ? '' : signedK(v))), font: '12px Rajdhani', size: 52 },
      ],
      series: [{}, { stroke: '#3aa0ff', fill: '#3aa0ff40', width: 1.5, points: { show: false } }, { stroke: '#ff4655', fill: '#ff465540', width: 1.5, points: { show: false } }],
      hooks: {
        draw: [
          (u) => {
            const ctx = u.ctx;
            const dpr = window.devicePixelRatio || 1;
            const top = u.bbox.top;
            const bot = u.bbox.top + u.bbox.height;
            ctx.save();
            ctx.lineWidth = 2 * dpr;
            for (const e of markerEvents) {
              const blue = e.team_id === blueTeamId;
              const x = u.valToPos(e.t / 60, 'x', true);
              const lane = e.event_type === 'kill' ? 22 : 8;
              const y = blue ? top + lane * dpr : bot - lane * dpr;
              const color = e.event_type === 'dragon' ? DRAGON[e.subtype ?? ''] ?? '#c8aa6e' : e.event_type === 'kill' ? (blue ? '#3aa0ff' : '#ff4655') : e.event_type === 'baron' ? '#b48cff' : '#c8aa6e';
              ctx.globalAlpha = e.t <= this.t ? 1 : 0.25;
              ctx.fillStyle = color;
              ctx.strokeStyle = color;
              glyph(ctx, e.event_type, x, y, (e.event_type === 'kill' ? 3.5 : 5) * dpr);
            }
            ctx.globalAlpha = 1;
            const px = u.valToPos(this.t / 60, 'x', true);
            ctx.strokeStyle = '#0ac8b9';
            ctx.shadowColor = '#0ac8b9';
            ctx.shadowBlur = 10;
            ctx.lineWidth = 2 * dpr;
            ctx.beginPath();
            ctx.moveTo(px, top);
            ctx.lineTo(px, bot);
            ctx.stroke();
            ctx.restore();
          },
        ],
      },
    };
    const u = new uPlot(opts, [mins, pos, neg], host);
    u.over.addEventListener('click', (ev) => {
      const m = u.posToVal((ev as MouseEvent).offsetX, 'x');
      this.t = Math.max(0, Math.min(duration, m * 60));
    });
    return u;
  }

  private toggle = () => {
    this.playing = !this.playing;
    if (this.playing) {
      if (this.t >= duration) this.t = 0;
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    } else cancelAnimationFrame(this.raf);
  };

  private loop = (now: number) => {
    if (!this.playing) return;
    this.t = Math.min(duration, this.t + ((now - this.last) / 1000) * this.speed);
    this.last = now;
    if (this.t >= duration) this.playing = false;
    if (this.playing) this.raf = requestAnimationFrame(this.loop);
  };

  private onSlide = (e: Event) => {
    this.t = Number((e.target as HTMLInputElement).value);
  };

  /** Keyboard: space plays/pauses, arrows move a minute (wired by the app). */
  key(e: KeyboardEvent): boolean {
    if (e.key === ' ') this.toggle();
    else if (e.key === 'ArrowRight') this.t = Math.min(duration, this.t + 60);
    else if (e.key === 'ArrowLeft') this.t = Math.max(0, this.t - 60);
    else return false;
    return true;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    cancelAnimationFrame(this.raf);
    this.rift?.destroy();
    this.gold?.destroy();
    this.ro?.disconnect();
  }
}
customElements.define('cz-replay', CzReplay);
void eventLabel;
