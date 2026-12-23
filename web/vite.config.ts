import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

// Locally the API runs on :8080 (cd api && ./mvnw spring-boot:run): the dev server forwards /api
// to it, so the browser sees one origin. The proxy drops the browser's Origin header
// (http://localhost:5173), which the API would refuse: to the API the call is same-origin, like
// curl. The deployed site calls the API directly (VITE_API_URL, see src/config.ts), allowed by the
// API's api.cors.allowed-origins. /feedback goes the same way to `wrangler dev` (cd feedback && pnpm
// dev), which lets a request without Origin through like the API does.
export default defineConfig({
  // Trial (src/trial/): the replay in Svelte and in Vue.
  plugins: [svelte(), vue()],
  // Tests run in Node, where Svelte would resolve to its server build.
  ...(process.env.VITEST ? { resolve: { conditions: ["browser"] } } : {}),
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: process.env.CBLOLZ_DEV_API ?? "http://localhost:8080",
        configure: (proxy) => {
          proxy.on("proxyReq", (request) => request.removeHeader("origin"));
        },
      },
      "/feedback": {
        target: process.env.CBLOLZ_DEV_FEEDBACK ?? "http://localhost:8787",
        configure: (proxy) => {
          proxy.on("proxyReq", (request) => request.removeHeader("origin"));
        },
      },
    },
  },
  build: {
    target: "es2022",
    // Small app: one CSS and one JS file, fonts hashed in assets/.
    assetsInlineLimit: 0,
  },
  test: {
    environment: "happy-dom",
    include: ["src/**/*.test.ts"],
  },
});
