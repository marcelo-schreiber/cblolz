// Where the visitor is, as entries of the browser's history: the start, a question's result, the
// replay of a game of it. The browser's own back and forward then work as the page's buttons do.
import { useEventListener } from "@vueuse/core";
import * as v from "valibot";
import { onMounted, shallowRef } from "vue";
import { Game, type GameRef } from "../answer";
import { MAX_QUESTION_LENGTH } from "../config";

/** Kept in history.state, so it survives a reload. */
const Place = v.object({
  /** Entries between this one and the start. */
  depth: v.pipe(v.number(), v.integer(), v.minValue(0)),
  /** The question whose result is on screen; null at the start. */
  question: v.nullable(v.pipe(v.string(), v.maxLength(MAX_QUESTION_LENGTH))),
  /** The replay over that result. */
  game: v.nullable(Game),
  /** Where the page was, for a place seen before; null in a new one. */
  scroll: v.nullable(v.number()),
});
export type Place = v.InferOutput<typeof Place>;

const START: Place = { depth: 0, question: null, game: null, scroll: null };

export function usePlaces() {
  const place = shallowRef(START);
  const scrolls = new Map<number, number>();

  /** A new entry; asking again what is on screen stays on the same one. */
  function go(question: string, game: GameRef | null = null) {
    const { depth, question: current } = place.value;
    const again = question === current && game === null;
    const next: Place = { depth: again ? depth : depth + 1, question, game, scroll: null };
    scrolls.set(depth, window.scrollY);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("q", question);
      if (again) window.history.replaceState(next, "", url);
      else window.history.pushState(next, "", url);
    } catch {
      // Not worth failing a question over (Safari limits how many entries a page may add).
    }
    place.value = next;
  }

  const back = () => window.history.back();

  /** Goes back to the start's own entry, so "back" from there leaves the site, as at first. */
  function home() {
    if (place.value.depth > 0) window.history.go(-place.value.depth);
    else place.value = { ...START, scroll: 0 };
  }

  useEventListener("popstate", (event: PopStateEvent) => {
    scrolls.set(place.value.depth, window.scrollY);
    const state = v.safeParse(Place, event.state);
    const to = state.success ? state.output : START;
    place.value = { ...to, scroll: scrolls.get(to.depth) ?? to.scroll ?? 0 };
  });
  // For a reload. On "pagehide" it would be too late: Firefox drops the change.
  useEventListener("scrollend", () => {
    window.history.replaceState({ ...place.value, scroll: window.scrollY }, "");
  });
  onMounted(() => {
    // The browser would scroll before the place is drawn.
    window.history.scrollRestoration = "manual";
    const state = v.safeParse(Place, window.history.state);
    if (state.success) place.value = { ...state.output, scroll: state.output.scroll ?? 0 };
  });

  return { place, go, back, home };
}
