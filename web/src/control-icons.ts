// The page's control icons as SVG paths, never text glyphs: those look different on every system.
// `back` and `external` are the League client's own; its play, pause and skip buttons exist only as
// 30 px pictures with a frame, so the same shapes are drawn here.
export interface ControlIcon {
  /** Side of the square the path is drawn on. */
  box: number;
  d: string;
}

export const CONTROL = {
  play: { box: 16, d: "M3 1.5 14 8 3 14.5z" },
  pause: { box: 16, d: "M3 2h3.5v12H3zM9.5 2H13v12H9.5z" },
  // With a bar: a bare triangle next to "Assistir" read as a second play button.
  next: { box: 16, d: "M2 2l8 6-8 6zM11 2h3v12h-3z" },
  previous: { box: 16, d: "M14 2L6 8l8 6zM2 2h3v12H2z" },
  left: { box: 16, d: "M11 2 4 8l7 6z" },
  right: { box: 16, d: "M5 2l7 6-7 6z" },
  back: {
    box: 16,
    d: "M6.4 3.2l.8.8L4 7.2h9.6l.8.8-.8.8H4L7.2 12l-.8.8L1.6 8z",
  },
  external: {
    box: 20,
    d: "M8 2H18V12H16V5.42L7.42 14 6.01 12.59 14.6 4H8zM2 6H9.77L7.77 8H4V16H12V12.25L14 10.25V18H2z",
  },
} satisfies Record<string, ControlIcon>;

export type ControlName = keyof typeof CONTROL;
