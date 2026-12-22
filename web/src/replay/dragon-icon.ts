// Dragons as small flat icons, one silhouette per element, drawn here on a 16x16 grid. The same
// paths serve the page (SVG) and the gold chart (canvas), both with the even-odd rule.
import { html } from "lit";
import { dragonNames } from "./format";

const PATHS: Record<string, string> = {
  // A flame.
  Infernal:
    "M8.6.7c.5 2.7 4.9 4.7 4.9 9.2A5.5 5.5 0 0 1 2.5 10c0-2.3 1.2-3.9 2.3-5.1.2 1.3.7 2.1 1.5 2.6C6.3 4.9 7 2.6 8.6.7zM8 14c1.4 0 2.3-1 2.3-2.3 0-1.5-1.5-2.2-2-3.7-1.2 1.1-2.6 2.2-2.6 3.8C5.7 13 6.6 14 8 14z",
  // Two peaks.
  Mountain: "M.5 14 5.8 3l3.1 5.7L10.7 6l4.8 8z",
  // Two waves.
  Ocean:
    "M1 4.8c1.75-2.5 3-2.5 4.67 0s2.92 2.5 4.67 0 3-2.5 4.66 0v3c-1.66-2.5-2.92-2.5-4.66 0s-3 2.5-4.67 0-2.92-2.5-4.67 0zM1 10.2c1.75-2.5 3-2.5 4.67 0s2.92 2.5 4.67 0 3-2.5 4.66 0v3c-1.66-2.5-2.92-2.5-4.66 0s-3 2.5-4.67 0-2.92-2.5-4.67 0z",
  Cloud: "M4.2 13.2a3.5 3.5 0 0 1-.5-6.97A4.6 4.6 0 0 1 12.5 6.7a3.28 3.28 0 0 1-.4 6.5z",
  // A hexagon with a lightning bolt cut out.
  Hextech: "M8 .7l6.3 3.65v7.3L8 15.3l-6.3-3.65v-7.3zM9.2 3 4.8 8.8h2.5L6.8 13l4.4-5.8H8.7z",
  // A round flask with two bubbles.
  Chemtech:
    "M5.3.8h5.4v1.9H9.7v3a5 5 0 1 1-3.4 0v-3h-1zM5.3 11a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 1 0-2.6 0zM8.7 9a1 1 0 1 0 2 0 1 1 0 1 0-2 0z",
  // A horned dragon's head, seen from the front.
  Elder:
    "M1.7.8c.2 2.5 1.2 4.2 3 4.9h6.6c1.8-.7 2.8-2.4 3-4.9 1.2 3.5.6 6.2-1.5 7.9L11 13l-3 2.4L5 13 3.2 8.7C1.1 7 .5 4.3 1.7.8zM4.8 8l.4 1.9 2 .8zM11.2 8l-2.4 2.7 2-.8z",
};

/** A plain diamond: a dragon whose element is missing or not known here. */
const UNKNOWN = "M8 1.5 14.5 8 8 14.5 1.5 8z";

export function dragonPath(subtype: string | null): string {
  return PATHS[subtype ?? ""] ?? UNKNOWN;
}

/** The element in Portuguese, for titles and screen readers. */
export function dragonName(subtype: string | null): string {
  return dragonNames[subtype ?? ""] ?? (subtype || "elemento desconhecido");
}

/** Decorative: the words beside it (or its container's) name the dragon. */
export function dragonIcon(subtype: string | null) {
  const known = subtype !== null && subtype in PATHS;
  return html`<svg
    class="drk ${known ? `d-${subtype}` : "m-dragon"}"
    viewBox="0 0 16 16"
    aria-hidden="true"
    focusable="false"
  >
    <path fill="currentColor" fill-rule="evenodd" d=${dragonPath(subtype)} />
  </svg>`;
}
