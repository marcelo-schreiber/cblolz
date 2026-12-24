// League's own icons (Riot's art; icons/README.md says where each file comes from), one set for
// every game: the files of a game's patch would miss some, as older patches have no void grub or
// Atakhan. The chart, the legend, the score, the feed and the event list all use these.
import atakhan from "./icons/atakhan.png";
import baron from "./icons/baron.png";
import chemtech from "./icons/dragon-chemtech.png";
import cloud from "./icons/dragon-cloud.png";
import elder from "./icons/dragon-elder.png";
import hextech from "./icons/dragon-hextech.png";
import infernal from "./icons/dragon-infernal.png";
import mountain from "./icons/dragon-mountain.png";
import ocean from "./icons/dragon-ocean.png";
import dragon from "./icons/dragon.png";
import inhibitor from "./icons/inhibitor.png";
import kill from "./icons/kill.png";
import riftHerald from "./icons/rift-herald.png";
import tower from "./icons/tower.png";
import voidGrub from "./icons/void-grub.png";
import { dragonNames } from "../format";

/** The kinds of event with a marker, in the legend's order. */
export const EVENTS: Record<string, { name: string; icon: string }> = {
  dragon: { name: "dragão", icon: dragon },
  void_grub: { name: "larva", icon: voidGrub },
  rift_herald: { name: "arauto", icon: riftHerald },
  baron: { name: "barão", icon: baron },
  atakhan: { name: "atakhan", icon: atakhan },
  tower: { name: "torre", icon: tower },
  inhibitor: { name: "inibidor", icon: inhibitor },
  kill: { name: "abate", icon: kill },
};

const DRAGONS: Record<string, string> = {
  Chemtech: chemtech,
  Cloud: cloud,
  Elder: elder,
  Hextech: hextech,
  Infernal: infernal,
  Mountain: mountain,
  Ocean: ocean,
};

/** A dragon has its element's icon, or the plain dragon if the element is missing or unknown. */
export function eventIcon(type: string, subtype: string | null = null): string | undefined {
  if (type === "dragon") return DRAGONS[subtype ?? ""] ?? dragon;
  return EVENTS[type]?.icon;
}

/** The element in Portuguese, for titles and screen readers. */
export function dragonName(subtype: string | null): string {
  return dragonNames[subtype ?? ""] ?? (subtype || "elemento desconhecido");
}
