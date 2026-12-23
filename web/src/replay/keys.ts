// What the keyboard does on the gold chart and on the time slider.

export type KeyAction = "toggle" | "start" | "end" | "next" | "previous" | { by: number };

const GOLD: Record<string, KeyAction> = {
  " ": "toggle",
  Home: "start",
  End: "end",
  ArrowRight: "next",
  ArrowUp: "next",
  ArrowLeft: "previous",
  ArrowDown: "previous",
};

const SLIDER: Record<string, KeyAction> = {
  " ": "toggle",
  Home: "start",
  End: "end",
  ArrowRight: { by: 60 },
  ArrowUp: { by: 60 },
  ArrowLeft: { by: -60 },
  ArrowDown: { by: -60 },
  PageUp: { by: 300 },
  PageDown: { by: -300 },
};

/** The action of a key press, or null for the browser's own (Alt+← is Back). */
export function keyAction(on: "gold" | "slider", e: KeyboardEvent): KeyAction | null {
  if (e.altKey || e.ctrlKey || e.metaKey) return null;
  return (on === "gold" ? GOLD : SLIDER)[e.key] ?? null;
}
