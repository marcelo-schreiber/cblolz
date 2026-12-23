// What each version of the replay gives the compare page and the shared tests: one function.
import type { Replay } from "../../replay/types";

export interface ReplayOptions {
  replay: Replay;
  /** Where the replay opens, in seconds. */
  start: number;
  /** The game's name, from the answer (the server's words, never the LLM's). */
  label: string;
}

export interface MountedReplay {
  /** Where to look for elements: the target, or Lit's shadow root. */
  root: ParentNode;
  /** Resolves once the page shows the latest state. */
  settled(): Promise<unknown>;
  destroy(): void;
}

export type MountReplay = (target: HTMLElement, options: ReplayOptions) => Promise<MountedReplay>;
