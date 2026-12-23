// Trial only: vue-tsc patches TypeScript's JavaScript compiler, which TypeScript 7 no longer ships,
// so the Vue files are checked with TypeScript 6 next to the project's own.
require("vue-tsc").run(require.resolve("typescript6/lib/tsc.js"));
