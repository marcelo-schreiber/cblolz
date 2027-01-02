/**
 * Where the API lives. In development it is empty: the Vite dev server forwards /api to the local
 * app (vite.config.ts). The built site calls Render directly, which allows this site's origin
 * (api.cors.allowed-origins). VITE_API_URL, set at build time on Netlify, overrides it.
 */
export const API_URL: string = (
  import.meta.env.VITE_API_URL ?? (import.meta.env.PROD ? "https://api.gume.lol" : "")
).replace(/\/+$/, "");

/**
 * Where "right/wrong" on an answer goes: a Cloudflare Worker (feedback/), not Render. In
 * development it is empty: the Vite dev server forwards /feedback to `wrangler dev`.
 * VITE_FEEDBACK_URL, set at build time on Netlify, overrides it.
 */
export const FEEDBACK_URL: string = (
  import.meta.env.VITE_FEEDBACK_URL ??
  (import.meta.env.PROD ? "https://cblolz-feedback.marcelorissette15.workers.dev" : "")
).replace(/\/+$/, "");

/** The API refuses longer questions (llm.max-question-length). */
export const MAX_QUESTION_LENGTH = 500;

/** The source code, linked from both pages. */
export const GITHUB_URL = "https://github.com/marcelo-schreiber/gume.lol";

/** The MCP server, which people add to their own assistant. Always the live one. */
export const MCP_URL = "https://api.gume.lol/mcp";

/** Opens Claude's "Add custom connector" filled in, for the visitor to confirm
    (claude.com/docs/connectors/building/directory-vs-custom). ChatGPT has no such link. */
export const ADD_TO_CLAUDE = `https://claude.ai/customize/connectors?${new URLSearchParams({
  modal: "add-custom-connector",
  connectorName: "Gume",
  connectorUrl: MCP_URL,
})}`;

/**
 * Riot's Data Dragon art, straight from its CDN: the replay takes the game's own patch, whose
 * version and keys parseReplay checked.
 */
export const DDRAGON = "https://ddragon.leagueoflegends.com/cdn";
