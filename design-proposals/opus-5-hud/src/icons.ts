// Chart-type icons as inline SVG: the Unicode glyphs used before (⌖, ⟋) are missing from the
// fonts and rendered as empty boxes.
import { html, svg, type SVGTemplateResult } from 'lit';

const PATHS: Record<string, SVGTemplateResult> = {
  bar: svg`<rect x="3" y="12" width="4" height="9" /><rect x="10" y="6" width="4" height="15" /><rect x="17" y="9" width="4" height="12" />`,
  pie: svg`<path d="M12 3a9 9 0 1 0 9 9h-9z" /><path d="M14 1.5v8.5h8.5A8.5 8.5 0 0 0 14 1.5z" />`,
  scatter: svg`<circle cx="5" cy="17" r="2" /><circle cx="9" cy="11" r="2" /><circle cx="14" cy="14" r="2" /><circle cx="18" cy="6" r="2" />`,
  line: svg`<path d="M2 18l6-6 4 3 9-9" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" />`,
  map: svg`<path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />`,
  text: svg`<rect x="3" y="5" width="18" height="2.5" /><rect x="3" y="11" width="18" height="2.5" /><rect x="3" y="17" width="11" height="2.5" />`,
};

/** A decorative 24x24 icon for a chart type (or text when there is no chart). */
export function chartIcon(type: string | undefined) {
  return html`<svg class="icon" viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true" focusable="false">${PATHS[type ?? 'text'] ?? PATHS.text}</svg>`;
}
