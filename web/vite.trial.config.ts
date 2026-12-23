// Builds and serves only the trial page, under the site's own Content-Security-Policy.
import { readFileSync } from "node:fs";
import { mergeConfig } from "vite";
import site from "./vite.config.ts";

const csp = /Content-Security-Policy = "([^"]+)"/.exec(
  readFileSync("../netlify.toml", "utf8"),
)![1]!;

export default mergeConfig(site, {
  build: { outDir: "dist/trial", rollupOptions: { input: "trial.html" }, manifest: true },
  preview: { port: 4174, headers: { "Content-Security-Policy": csp } },
});
