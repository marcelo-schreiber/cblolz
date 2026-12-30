// The items' names in English, from Data Dragon at the game's patch. If they do not load, the
// Portuguese ones of the game's file stay.
import * as v from "valibot";
import { DDRAGON } from "../config";
import type { Timeline } from "./timeline";

const Items = v.object({ data: v.record(v.string(), v.object({ name: v.string() })) });

export async function englishItems(timeline: Timeline): Promise<void> {
  const url = `${DDRAGON}/${timeline.game.ddragon_version}/data/en_US/item.json`;
  const body: unknown = await fetch(url)
    .then((response) => response.json())
    .catch(() => null);
  const items = v.safeParse(Items, body);
  if (!items.success) return;
  for (const [id, { name }] of Object.entries(items.output.data)) {
    timeline.itemNames.set(Number(id), name);
  }
}
