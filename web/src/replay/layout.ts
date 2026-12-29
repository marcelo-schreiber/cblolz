// The map's size follows what is around it: CSS alone cannot say "the largest square that fits".

/** Three columns with the map in the middle, against one or two stacked columns. */
export const WIDE = "(min-width: 1280px)";

/** Keeps the map as large as fits in the replay's `root`; returns how to stop. */
export function fitMap(root: HTMLElement, wide: boolean): () => void {
  const fit = wide ? () => fitWide(root) : () => fitStacked(root);
  const observer = new ResizeObserver(fit);
  observer.observe(root);
  // The bars change height with text size and wrapping.
  for (const bar of root.querySelectorAll(".hud-top, .transport")) observer.observe(bar);
  window.addEventListener("resize", fit);
  fit();
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", fit);
  };
}

/** Largest square that fits the row's height and the width left by the three other columns (at
    least 250 px each, 20 px apart). */
function fitWide(root: HTMLElement): void {
  const cell = root.querySelector<HTMLElement>(".map-cell")!;
  const fixed = window.matchMedia("(min-height: 860px)").matches;
  const byHeight = fixed ? cell.clientHeight : window.innerHeight * 0.62;
  const byWidth = root.clientWidth - 3 * 250 - 3 * 20;
  const size = Math.round(Math.max(260, Math.min(byHeight, byWidth, 680)));
  root.style.setProperty("--map-size", `${size}px`);
}

/** The largest size that leaves the map fully visible between the score bar and the controls. */
function fitStacked(root: HTMLElement): void {
  root.style.removeProperty("--map-size");
  const map = root.querySelector<HTMLElement>(".map")!;
  const controls = root.querySelector<HTMLElement>(".transport")!;
  // The map's top on the page (it sits below the score bar, so its own size doesn't move it).
  const above = map.getBoundingClientRect().top + window.scrollY;
  // Fixed controls cover the bottom.
  const below =
    getComputedStyle(controls).position === "fixed"
      ? window.innerHeight - controls.getBoundingClientRect().top + 12
      : 0;
  const room = window.innerHeight - above - below;
  // On phones the tabs and the line for now are in sight under it, and some of the list where the
  // map is big enough.
  const phone = window.matchMedia("(max-width: 760px)").matches;
  const size = phone ? Math.min(room - 118, Math.max(280, room - 258)) : room;
  const free = Math.max(200, Math.round(size));
  root.style.setProperty("--free", `${free}px`);
}

/** Brings the map into view on stacked layouts. Focus follows, so the next Tab starts there. */
export function revealMap(map: HTMLElement): void {
  if (window.matchMedia(WIDE).matches) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  map.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
  map.focus({ preventScroll: true });
}
