# Trial: the replay in Svelte and in Vue

The same replay three times, to compare how each reads. The site does not use anything here.

- `pnpm trial` opens `/trial.html`, which switches between the versions at the same moment of the
  same game (`?v=lit|svelte|vue&t=<seconds>`). `pnpm trial:csp` does it with the production build
  under the site's Content-Security-Policy.
- `shared/`: the game's timeline, words, gold chart, map and layout, in plain TypeScript.
- `svelte/`, `vue/`: the two ports. `lit/`: today's `src/replay/`, unchanged.
- `replay.test.ts` runs the same checks on the three, and compares everything they say.

Once decided: move the chosen port and `shared/` to `src/replay/`, and delete this folder, `trial.html`,
`vite.trial.config.ts` and the other framework's packages, plugins and scripts.
