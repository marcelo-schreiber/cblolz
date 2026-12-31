// Where the visitor is, as entries of the browser's history: the start, a question's result, an
// answer someone shared, the replay of a game. The browser's own back and forward then work as the
// page's buttons do, and the address of each place is a link to it.
import { useEventListener } from "@vueuse/core";
import * as v from "valibot";
import { onMounted, shallowRef } from "vue";
import { Game } from "../answer";
import { MAX_QUESTION_LENGTH } from "../config";
import { addressOf, home as start, ShareId } from "../links";

/** Kept in history.state, so it survives a reload. */
const Place = v.object({
  /** Entries between this one and the start. */
  depth: v.pipe(v.number(), v.integer(), v.minValue(0)),
  /** The question whose result is on screen; null at the start. */
  question: v.nullable(v.pipe(v.string(), v.maxLength(MAX_QUESTION_LENGTH))),
  /** The id of the shared answer on screen, in place of a question of this visitor. */
  shared: v.nullish(ShareId, null),
  /** The replay over that result, or over the start if a link led to it. */
  game: v.nullable(Game),
  /** Where the page was, for a place seen before; null in a new one. */
  scroll: v.nullable(v.number()),
});
export type Place = v.InferOutput<typeof Place>;
/** Somewhere to go: what is left out is null. */
export type Target = Partial<Pick<Place, "question" | "shared" | "game">>;

const START: Place = { depth: 0, question: null, shared: null, game: null, scroll: null };

/** Which result a place shows ("" for none). A question is trimmed, so it is never a shared one's. */
export const resultOf = ({ question, shared }: Place): string =>
  shared === null ? (question ?? "") : ` ${shared}`;

/** The same entry of the browser's history, with its question now in full (`rename`). */
export const renamed = (now: Place, before: Place): boolean =>
  now.depth === before.depth && before.question !== null && resultOf(now) !== resultOf(before);

/** `linked`: where the address leads, for who arrives by a link. */
export function usePlaces(linked: () => Target | null) {
  const place = shallowRef(START);
  const scrolls = new Map<number, number>();

  /** A new entry; asking again what is on screen stays on the same one. */
  function go(target: Target) {
    const { depth } = place.value;
    const next: Place = { ...START, ...target };
    const again = next.game === null && resultOf(next) === resultOf(place.value);
    next.depth = again ? depth : depth + 1;
    scrolls.set(depth, window.scrollY);
    try {
      const url = addressOf(next);
      if (again) window.history.replaceState(next, "", url);
      else window.history.pushState(next, "", url);
    } catch {
      // Not worth failing a question over (Safari limits how many entries a page may add).
    }
    place.value = next;
  }

  /** The question of the place on screen is now known in full: the same entry, with its own link. */
  function rename(question: string) {
    const next: Place = { ...place.value, question };
    window.history.replaceState(next, "", addressOf(next));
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
    if (state.success) {
      place.value = { ...state.output, scroll: state.output.scroll ?? 0 };
      return;
    }
    const target = linked();
    if (!target) return;
    // The start goes under it, so the ways back lead there and not out of the site.
    window.history.replaceState(START, "", start());
    go(target);
  });

  return { place, go, rename, back, home };
}
