// The trial's page (/trial.html, not part of the site): the same game in today's Lit replay and in
// the Svelte and Vue ports. Switching keeps the time. ?v=svelte&t=600 opens one directly.
import "@fontsource-variable/cinzel/wght.css";
import "@fontsource/rajdhani/500.css";
import "@fontsource/rajdhani/600.css";
import "@fontsource/rajdhani/700.css";
import "uplot/dist/uPlot.min.css";
import "../styles/tokens.css";
import "../styles/main.css";
import "./compare.css";
import { parseReplay } from "../replay/parse";
import type { Replay } from "../replay/types";
import type { MountedReplay, MountReplay } from "./shared/port";

const VERSIONS: Record<string, () => Promise<{ mountReplay: MountReplay }>> = {
  lit: () => import("./lit/mount"),
  svelte: () => import("./svelte/mount"),
  vue: () => import("./vue/mount"),
};

const bar = document.querySelector<HTMLElement>(".trial-bar")!;
const target = document.querySelector<HTMLElement>("#replay")!;
let shown: MountedReplay | null = null;

/** Each version gets its own copy, through the same check the site makes. */
async function loadGame(): Promise<Replay> {
  const { default: game } = await import("./game.json");
  return parseReplay(structuredClone(game))!;
}

async function open(version: string, t: number) {
  const [{ mountReplay }, replay] = await Promise.all([VERSIONS[version]!(), loadGame()]);
  shown?.destroy();
  const { blue_team, red_team, tournament } = replay.game;
  shown = await mountReplay(target, {
    replay,
    start: t,
    label: `${blue_team} x ${red_team}, ${tournament}`,
  });
  for (const link of bar.querySelectorAll("a")) {
    if (link.dataset.version === version) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  document.documentElement.dataset.shown = version;
}

const params = new URLSearchParams(window.location.search);
for (const version of Object.keys(VERSIONS)) {
  const link = document.createElement("a");
  link.href = `?v=${version}`;
  link.dataset.version = version;
  link.textContent = version;
  link.addEventListener("click", (event) => {
    event.preventDefault();
    const slider = shown?.root.querySelector<HTMLInputElement>("input[type=range]");
    void open(version, Number(slider?.value ?? 0));
  });
  bar.append(link);
}
const first = params.get("v") ?? "svelte";
void open(first in VERSIONS ? first : "svelte", Number(params.get("t") ?? 600));
