// Today's replay, untouched, behind the same function as the two ports.
import { load } from "../../replay/state";
import type { CzReplay } from "../../replay/replay-element";
import "../../replay/replay-element";
import type { MountReplay } from "../shared/port";

export const mountReplay: MountReplay = async (target, { replay, start, label }) => {
  load(replay);
  const element = document.createElement("cz-replay") as CzReplay;
  element.t = start;
  element.label = label;
  target.append(element);
  await element.updateComplete;
  return {
    root: element.shadowRoot!,
    settled: () => element.updateComplete,
    destroy: () => element.remove(),
  };
};
