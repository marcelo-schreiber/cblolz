import vue from "@vitejs/plugin-vue";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { createServer, type Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** What each HTML file holds, and which page of the site it is (links.ts). */
const PAGES: Record<string, readonly [component: string, page: string]> = {
  "/index.html": ["App", "home"],
  "/en.html": ["App", "home"],
  "/sobre.html": ["About", "about"],
  "/about.html": ["AboutEnglish", "about"],
  "/conectar.html": ["Connect", "connect"],
  "/connect.html": ["Connect", "connect"],
  "/privacidade.html": ["Privacy", "privacy"],
  "/privacy.html": ["Privacy", "privacy"],
};

/**
 * Writes the pages into their HTML: search engines and the first paint do not wait for code. Only
 * App.vue is then taken over by the browser (main.ts); the other pages and the footer stay as written.
 * The language is the one of the file's <html lang>.
 */
function prerender(): Plugin {
  return {
    name: "prerender",
    async transformIndexHtml(html, { path }) {
      const held = PAGES[path];
      if (!held) throw new Error(`No page for ${path}`);
      const [component, page] = held;
      const vite = await createServer({
        configFile: false,
        plugins: [vue()],
        server: { middlewareMode: true, ws: false, watch: null },
        optimizeDeps: { noDiscovery: true },
        appType: "custom",
        logLevel: "error",
      });
      const render = async (name: string, props = {}) => {
        const { default: view } = await vite.ssrLoadModule(`/src/page/${name}.vue`);
        return renderToString(createSSRApp(view, props));
      };
      try {
        const { locale } = await vite.ssrLoadModule("/src/i18n.ts");
        locale.value = /<html lang="([^"]+)"/.exec(html)![1];
        const props = component === "App" ? { options: { baseUrl: "" } } : {};
        const body = await render(component, props);
        const footer = await render("Footer", { page });
        return html.replace("<!--app-->", () => body).replace("<!--footer-->", () => footer);
      } finally {
        await vite.close();
      }
    },
  };
}

/**
 * Counts visits with Cloudflare Web Analytics (no cookies; it leaves out the ?q= of the address).
 * Only in the build, so `pnpm dev` is not counted. `spa: false`: moving between answers and replays
 * is not a new page view. The token is public. Its two addresses are in the CSP (netlify.toml).
 */
function visitCounter(): Plugin {
  return {
    name: "visit-counter",
    apply: "build",
    transformIndexHtml: (html) =>
      html.replace(
        "</body>",
        `  <script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "2ef8a5f3bd6f4431bc4194edf4ac118c", "spa": false}'></script>\n  </body>`,
      ),
  };
}

// Locally the API runs on :8080 (cd api && ./mvnw spring-boot:run): the dev server forwards /api
// to it, so the browser sees one origin. The proxy drops the browser's Origin header
// (http://localhost:5173), which the API would refuse: to the API the call is same-origin, like
// curl. The deployed site calls the API directly (VITE_API_URL, see src/config.ts), allowed by the
// API's api.cors.allowed-origins. /feedback goes the same way to `wrangler dev` (cd feedback && pnpm
// dev), which lets a request without Origin through like the API does.
export default defineConfig({
  plugins: [vue(), prerender(), visitCounter()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: process.env.CBLOLZ_DEV_API ?? "http://localhost:8080",
        configure: (proxy) => {
          proxy.on("proxyReq", (request) => request.removeHeader("origin"));
        },
      },
      // The feedback Worker again: answers people share.
      "/share": {
        target: process.env.CBLOLZ_DEV_FEEDBACK ?? "http://localhost:8787",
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
    rolldownOptions: { input: Object.keys(PAGES).map((path) => path.slice(1)) },
    // Small app: one CSS and one JS file, fonts hashed in assets/.
    assetsInlineLimit: 0,
  },
  test: {
    environment: "happy-dom",
    include: ["src/**/*.test.ts"],
  },
});
