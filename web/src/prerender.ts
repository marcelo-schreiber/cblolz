// The page as HTML, for index.html: search engines and the first paint do not wait for the code.
// Runs in Node when the site is built (vite.config.ts), never in the browser.
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import App from "./page/App.vue";

export const prerender = () => renderToString(createSSRApp(App, { options: { baseUrl: "" } }));
