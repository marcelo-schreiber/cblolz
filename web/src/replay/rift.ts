// PixiJS (WebGL) Summoner's Rift. One class for both uses: answer points and the live replay.
import "pixi.js/unsafe-eval"; // no eval at runtime: works under a CSP without 'unsafe-eval'
import { Application, Assets, Container, Graphics, Sprite, type Texture } from "pixi.js";
import { mapToUnit } from "./format";
import { championImage, mapImage, players, type PlayerAt } from "./state";
import type { GameEvent } from "./types";

const BLUE = 0x3aa0ff;
const RED = 0xff4655;
const GOLD = 0xc8aa6e;
const HEX = 0x0ac8b9;

export class PixiRift {
  private app = new Application();
  private size = 0;
  private map: Sprite | null = null;
  private fx = new Graphics();
  private pts = new Graphics();
  private tokens = new Map<
    string,
    { root: Container; ring: Graphics; glow: Graphics; face: Sprite }
  >();
  readonly ready: Promise<void>;
  private destroyed = false;
  /** True once Application.init resolved: only then can the app be destroyed. */
  private started = false;
  private answer: { x: number; y: number }[] | null = null;
  private selected: number | null = null;
  private readonly still = window.matchMedia("(prefers-reduced-motion: reduce)");
  /** Where each champion was drawn last (CSS pixels), for hover and tap. */
  private drawn: { nick: string; x: number; y: number }[] = [];

  constructor(private host: HTMLElement) {
    this.ready = this.init();
  }

  private async init(): Promise<void> {
    await this.app.init({
      backgroundAlpha: 0,
      antialias: true,
      resizeTo: this.host,
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
      preference: "webgl",
    });
    this.started = true;
    // Destroyed while init was running: nobody else will free the app, so do it here.
    if (this.destroyed) return this.release();
    // The host carries the label; the canvas is decoration for assistive tech.
    this.app.canvas.setAttribute("aria-hidden", "true");
    // Pixi sets touch-action: none, which stops a swipe on a phone-sized map from scrolling.
    this.app.canvas.style.touchAction = "pan-y";
    this.host.append(this.app.canvas);
    const map = mapImage();
    const urls = [
      map,
      ...players
        .map((p) => championImage(p.ddragon_key))
        .filter((u): u is string => u !== undefined),
    ];
    // No decoding in a worker: it would start from a blob: URL, which the CSP does not allow.
    Assets.setPreferences({ preferWorkers: false });
    const tex = (await Assets.load(urls)) as Record<string, Texture>;
    if (this.destroyed) return this.release();
    this.map = new Sprite(tex[map]);
    this.map.alpha = 0.92;
    this.app.stage.addChild(this.map, this.pts, this.fx);
    for (const p of players) {
      const root = new Container();
      const glow = new Graphics();
      const ring = new Graphics();
      const face = new Sprite(tex[championImage(p.ddragon_key) ?? ""]);
      face.anchor.set(0.5);
      const mask = new Graphics().circle(0, 0, 1).fill(0xffffff);
      face.mask = mask;
      root.addChild(glow, ring, face, mask);
      root.label = p.nickname;
      (root as Container & { side?: string }).side = p.side;
      this.app.stage.addChild(root);
      this.tokens.set(p.nickname, { root, ring, glow, face });
    }
    this.layout();
    // One handler for the app's whole life (adding one per call leaked listeners).
    this.app.renderer.on("resize", () => {
      this.layout();
      this.drawPoints();
    });
  }

  private layout(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    this.size = Math.min(w, h);
    if (this.map) {
      this.map.width = this.size;
      this.map.height = this.size;
    }
    const r = Math.max(10, this.size * 0.03);
    for (const [nick, t] of this.tokens) {
      const side = players.find((p) => p.nickname === nick)!.side;
      const color = side === "blue" ? BLUE : RED;
      t.glow
        .clear()
        .circle(0, 0, r + 8)
        .fill({ color, alpha: 0.25 });
      t.ring
        .clear()
        .circle(0, 0, r + 2.5)
        .fill(0x010a13)
        .stroke({ width: 2.5, color });
      t.face.width = r * 2;
      t.face.height = r * 2;
      (t.face.mask as Graphics).clear().circle(0, 0, r).fill(0xffffff);
    }
  }

  private px(x: number, y: number): [number, number] {
    const [u, v] = mapToUnit(x, y);
    return [u * this.size, v * this.size];
  }

  /** Answer mode: result rows as glowing points; tokens hidden. */
  points(data: { x: number; y: number }[]): void {
    if (this.destroyed || !this.map) return;
    for (const t of this.tokens.values()) t.root.visible = false;
    this.answer = data;
    this.drawPoints();
  }

  /** Highlights one answer point (keyboard or tap), or none. */
  select(i: number | null): void {
    this.selected = i;
    this.drawPoints();
  }

  /** Where answer point i is drawn (CSS pixels from the map's top-left), for the tooltip. */
  pointPos(i: number): [number, number] | null {
    const d = this.answer?.[i];
    return d ? this.px(d.x, d.y) : null;
  }

  /** Index of the answer point nearest to a spot on the map (CSS pixels), or null if none is close. */
  nearest(cssX: number, cssY: number): number | null {
    if (!this.answer) return null;
    let best: number | null = null;
    let bestD = 28 * 28;
    this.answer.forEach((d, i) => {
      const [x, y] = this.px(d.x, d.y);
      const dd = (x - cssX) ** 2 + (y - cssY) ** 2;
      if (dd < bestD) {
        bestD = dd;
        best = i;
      }
    });
    return best;
  }

  private drawPoints(): void {
    if (!this.answer || this.destroyed) return;
    this.pts.clear();
    this.answer.forEach((d) => {
      const [x, y] = this.px(d.x, d.y);
      this.pts.circle(x, y, 9).fill({ color: HEX, alpha: 0.18 });
      this.pts.circle(x, y, 4).fill(HEX).stroke({ width: 1.5, color: 0x010a13 });
    });
    if (this.selected !== null && this.answer[this.selected]) {
      const d = this.answer[this.selected]!;
      const [x, y] = this.px(d.x, d.y);
      this.pts.circle(x, y, 13).stroke({ width: 3, color: GOLD });
      this.pts.circle(x, y, 5).fill(0xf0e6d2).stroke({ width: 1.5, color: 0x010a13 });
    }
  }

  /** Replay mode: champion tokens at time t plus pulses for recent fights and objectives. */
  frame(list: PlayerAt[], evts: GameEvent[], t: number): void {
    if (!this.map) return;
    this.drawn = [];
    // Fights stack champions on one spot: push each token off the ones already placed, around a
    // small circle, so every face stays visible (positions move by at most a token or two).
    const r = Math.max(10, this.size * 0.03) + 2;
    for (const pa of list) {
      const tok = this.tokens.get(pa.player.nickname);
      if (!tok) continue;
      let [x, y] = this.px(pa.x, pa.y);
      for (let tries = 0; tries < 12; tries++) {
        const hit = this.drawn.find((d) => (d.x - x) ** 2 + (d.y - y) ** 2 < (r * 1.7) ** 2);
        if (!hit) break;
        const a = Math.atan2(y - hit.y, x - hit.x) || tries * 2.4;
        x = hit.x + Math.cos(a) * r * 1.8;
        y = hit.y + Math.sin(a) * r * 1.8;
      }
      x = Math.max(r, Math.min(this.size - r, x));
      y = Math.max(r, Math.min(this.size - r, y));
      this.drawn.push({ nick: pa.player.nickname, x, y });
      tok.root.position.set(x, y);
      tok.root.alpha = pa.dead ? 0.3 : 1;
      // Reduced motion: a steady glow instead of a pulse.
      tok.glow.alpha = pa.dead
        ? 0
        : this.still.matches
          ? 0.8
          : 0.6 + 0.4 * Math.sin(performance.now() / 300);
    }
    this.fx.clear();
    for (const e of evts) {
      const age = t - e.t;
      if (age < 0 || age > 20 || e.x === null || e.y === null) continue;
      const [x, y] = this.px(e.x, e.y);
      const k = age / 20;
      const color =
        e.event_type === "kill"
          ? players.find((p) => p.nickname === e.killer)?.side === "blue"
            ? BLUE
            : RED
          : GOLD;
      this.fx.circle(x, y, 6 + k * 34).stroke({ width: 2.5, color, alpha: 1 - k });
      if (e.event_type !== "kill") this.fx.circle(x, y, 4).fill({ color: GOLD, alpha: 1 - k });
    }
  }

  /** The champion drawn nearest a spot on the map (CSS pixels), if one is close enough. */
  tokenAt(cssX: number, cssY: number): string | null {
    const reach = Math.max(14, this.size * 0.04);
    let best: string | null = null;
    let bestD = reach * reach;
    for (const d of this.drawn) {
      const dd = (d.x - cssX) ** 2 + (d.y - cssY) ** 2;
      if (dd < bestD) {
        bestD = dd;
        best = d.nick;
      }
    }
    return best;
  }

  /** Safe at any time: before init finishes, init itself releases the app once it resolves. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.started) this.release();
  }

  private release(): void {
    this.app.destroy(true, { children: true });
  }
}
