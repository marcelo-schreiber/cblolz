// The page's words in its two languages (vue-i18n). Each HTML file has one: main.ts and the build take
// it from <html lang>. `t` is used as it is by components and by plain TypeScript alike, so no plugin.
import { createI18n } from "vue-i18n";
import en from "./locales/en";
import pt from "./locales/pt";

export const MESSAGES = { "pt-BR": pt, en };
export type Locale = keyof typeof MESSAGES;

const { global } = createI18n({
  legacy: false,
  locale: "pt-BR" as Locale,
  messages: MESSAGES,
});

type Keys<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Keys<T[K]>}`;
}[keyof T & string];

/** The language of the page, also for Intl. */
export const locale = global.locale;

/** The words of a key, with values for its {places} or a number that picks "one | many". */
export const t = global.t as {
  (key: Keys<typeof pt>, values?: Record<string, unknown>): string;
  (key: Keys<typeof pt>, count: number): string;
};

/** The words for a name that came from the data, or undefined if there are none for it. */
export function lookup(group: keyof typeof pt, name: string | null): string | undefined {
  const key = `${group}.${name}`;
  return global.te(key) ? global.t(key) : undefined;
}
