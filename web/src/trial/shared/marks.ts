// The gold chart's markers: one glyph and color per objective, the same in the chart, the legend
// and the event list (a dragon's is its element's icon; the one here is for an unknown element).
import { DRAGON } from "../../chart/colors";
import type { GameEvent } from "../../replay/types";
import { dragonPath } from "./dragons";

export const MARK: Record<string, { glyph: string; color: string; name: string }> = {
  dragon: { glyph: "◆", color: "#c8aa6e", name: "dragão" },
  void_grub: { glyph: "●", color: "#9d8cff", name: "larva" },
  rift_herald: { glyph: "⬢", color: "#4fe0d0", name: "arauto" },
  baron: { glyph: "■", color: "#b48cff", name: "barão" },
  atakhan: { glyph: "★", color: "#ff8a3d", name: "atakhan" },
  tower: { glyph: "▲", color: "#c8aa6e", name: "torre" },
  inhibitor: { glyph: "✦", color: "#f0e6d2", name: "inibidor" },
  kill: { glyph: "✕", color: "#f0e6d2", name: "abate" },
};

export function dragonColor(subtype: string | null): string {
  return DRAGON[subtype ?? ""] ?? MARK.dragon!.color;
}

export function markColor(e: GameEvent, blue: boolean): string {
  if (e.event_type === "dragon") return dragonColor(e.subtype);
  if (e.event_type === "kill") return blue ? "#3aa0ff" : "#ff4655";
  return MARK[e.event_type]?.color ?? "#c8aa6e";
}

/** Size of a dragon's icon on the chart: larger than the plain marks, so its element shows. */
const DRAGON_MARK = 14;

/** Draws an event's marker centered on a spot (`px`: canvas pixels per CSS pixel). */
export function drawMark(
  ctx: CanvasRenderingContext2D,
  e: GameEvent,
  x: number,
  y: number,
  px: number,
): void {
  if (e.event_type === "dragon") return drawDragon(ctx, e.subtype, x, y, (DRAGON_MARK / 16) * px);
  const r = (e.event_type === "kill" ? 3.5 : 5) * px;
  ctx.beginPath();
  switch (e.event_type) {
    case "kill":
      ctx.moveTo(x - r, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.moveTo(x + r, y - r);
      ctx.lineTo(x - r, y + r);
      ctx.stroke();
      return;
    case "void_grub":
      ctx.arc(x, y, r * 0.8, 0, Math.PI * 2);
      break;
    case "baron":
      ctx.rect(x - r, y - r, r * 2, r * 2);
      break;
    case "tower":
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.lineTo(x - r, y + r);
      break;
    case "atakhan":
      star(ctx, x, y, r, 5, 0.45);
      break;
    case "inhibitor":
      star(ctx, x, y, r, 4, 0.35);
      break;
    default:
      for (let i = 0; i < 6; i++)
        ctx.lineTo(x + r * Math.cos((i * Math.PI) / 3), y + r * Math.sin((i * Math.PI) / 3));
  }
  ctx.closePath();
  ctx.fill();
}

function star(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  points: number,
  inner: number,
): void {
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI) / points - Math.PI / 2;
    const rr = i % 2 === 0 ? r * 1.2 : r * inner;
    ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
  }
}

/** The dragon's icon is a 16x16 path. */
function drawDragon(
  ctx: CanvasRenderingContext2D,
  subtype: string | null,
  x: number,
  y: number,
  k: number,
): void {
  ctx.save();
  ctx.translate(x - 8 * k, y - 8 * k);
  ctx.scale(k, k);
  ctx.fill(new Path2D(dragonPath(subtype)), "evenodd");
  ctx.restore();
}
