<!-- /about: the English /sobre (About.vue), for a visitor who may not know CBLOL and wants to see how
     it is built: one question followed from its SQL to its answer. Written into about.html by the
     build and never run in the browser. Its pictures are public/about-*.webp. -->
<script setup lang="ts">
import { GITHUB_URL } from "../config";
import { ABOUT_FAQ } from "./faq";
import FaqList from "./FaqList.vue";
import LanguageLink from "./LanguageLink.vue";

/** All three are examples or have their own link, so a tap opens what the page shows. */
const TRACED_QUESTION = "Who bought Infinity Edge the fastest in 2024?";
const CHART_QUESTION = "How many titles has each team won since 2022?";
const REPLAY = "/en?jogo=LOLTMNT01_335992&t=1926";
const ask = (question: string) => `/en?q=${encodeURIComponent(question)}`;

/** What the model wrote for TRACED_QUESTION in the evals of 2026-12-30, only laid out; the answer
    below is its own too. Fixed text: the API never sends the SQL. */
const SQL = `SELECT p.nickname AS "Player",
       ip.game_id AS "Game",
       ip.game_time_seconds AS "Second of the play"
FROM item_purchases ip
JOIN players p ON p.id = ip.player_id
JOIN items i ON i.id = ip.item_id
JOIN games g ON g.id = ip.game_id
WHERE i.name_en ILIKE '%infinity edge%' AND g.year = 2024
QUALIFY rank() OVER (ORDER BY ip.game_time_seconds ASC) = 1`;
</script>

<template>
  <header class="topbar">
    <nav class="nav" aria-label="Main">
      <a class="wordmark" href="/en">cblolz</a>
      <span class="nav-links">
        <a href="/en">Ask</a>
        <LanguageLink about />
        <a class="nav-github" :href="GITHUB_URL" rel="noopener">GitHub</a>
      </span>
    </nav>
  </header>
  <main class="about">
    <header>
      <h1 class="hero-title">About cblolz</h1>
      <p class="hero-lead">
        CBLOL is Brazil's top League of Legends league. You ask about it in plain English and get a
        short answer, with the data behind it.
      </p>
      <a class="btn-hex" href="/en">Ask a question</a>
    </header>

    <section aria-labelledby="how">
      <h2 id="how" class="section-title">One question, step by step</h2>
      <p>
        “<a :href="ask(TRACED_QUESTION)">{{ TRACED_QUESTION }}</a
        >”
      </p>
      <ol class="about-steps traced">
        <li>
          <h3>An AI writes the SQL</h3>
          <p>It knows the tables and what each column means. It does not see any rows yet.</p>
          <pre class="about-sql" tabindex="0" aria-label="The SQL"><code>{{ SQL }}</code></pre>
        </li>
        <li>
          <h3>The site checks it before running it</h3>
          <p>
            Only one SELECT passes, with known tables and functions. It runs on a read-only DuckDB,
            in a separate process with no network and with limits on time and memory. If it fails,
            the AI gets the error and tries again.
          </p>
        </li>
        <li>
          <h3>The database answers</h3>
          <div class="table-wrap">
            <table class="data-table few">
              <thead>
                <tr>
                  <th scope="col">Player</th>
                  <th scope="col">Game</th>
                  <th scope="col" class="num">Second of the play</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Smiley</td>
                  <td>LOLTMNT02_154475</td>
                  <td class="num">622</td>
                </tr>
              </tbody>
            </table>
          </div>
        </li>
        <li>
          <h3>The AI writes the answer</h3>
          <p class="about-answer">
            Smiley bought Infinity Edge the fastest in 2024, at 10:22 into game 1 of Vivo Keyd Stars
            vs RED Canids during CBLOL 2024 Split 2 Playoffs round 2.
          </p>
          <p>
            Every number has to come from the rows or the query. If one does not, the text is
            dropped and you see the table.
          </p>
        </li>
      </ol>
    </section>

    <section aria-labelledby="numbers">
      <h2 id="numbers" class="section-title">How well it works</h2>
      <dl class="about-data">
        <div>
          <dt>73 of 75</dt>
          <dd>
            Test questions answered right on December 30, 2026. Most are graded by comparing the
            rows with those of a query written by hand, and none by another AI.
          </dd>
        </div>
        <div>
          <dt>US$ 0.0002</dt>
          <dd>What the AI costs for a typical question.</dd>
        </div>
        <div>
          <dt>512 MB</dt>
          <dd>Memory of the free server that runs the API and the database.</dd>
        </div>
      </dl>
    </section>

    <section aria-labelledby="charts">
      <h2 id="charts" class="section-title">Comparisons come with a chart</h2>
      <p>
        You can download it as an image. The table is in the “Data” tab, and “Share” makes a link to
        the answer.
      </p>
      <figure>
        <figcaption>
          The answer to “<a :href="ask(CHART_QUESTION)">{{ CHART_QUESTION }}</a
          >”
        </figcaption>
        <a
          :href="ask(CHART_QUESTION)"
          tabindex="-1"
          aria-label="Open this answer"
          aria-describedby="chart-picture"
          ><picture>
            <source
              media="(max-width: 760px)"
              srcset="/about-chart-phone.webp"
              width="716"
              height="1167"
            />
            <img
              id="chart-picture"
              class="about-shot"
              src="/about-chart.webp"
              width="1840"
              height="1199"
              loading="lazy"
              alt="An answer on the site: LOUD has 5 titles since 2022 and FURIA has 2. RED Canids, LØS, Vivo Keyd Stars and paiN Gaming have 1 each. Below, a bar chart of these numbers."
            /> </picture
        ></a>
      </figure>
    </section>

    <section class="wide" aria-labelledby="replays">
      <div>
        <h2 id="replays" class="section-title">Watch the game on the map</h2>
        <p>
          Answers about one game or play open its replay, with the draft, where the ten players
          were, kills, objectives, items and the gold lead.
        </p>
      </div>
      <figure>
        <figcaption>A replay of the longest game of 2026</figcaption>
        <a
          :href="REPLAY"
          tabindex="-1"
          aria-label="Watch this replay"
          aria-describedby="replay-picture"
          ><picture>
            <source
              media="(max-width: 999px)"
              srcset="/about-replay-phone.webp"
              width="744"
              height="1648"
            />
            <img
              id="replay-picture"
              class="about-shot"
              src="/about-replay.webp"
              width="1848"
              height="1257"
              loading="lazy"
              alt="Replay of Leviatan against paiN Gaming in the 2026 CBLOL Cup: score at the top, a map with the players, a list of kills and the controls."
            /> </picture
        ></a>
      </figure>
    </section>

    <section aria-labelledby="data">
      <h2 id="data" class="section-title">What is in the data</h2>
      <p>
        2,075 games from Leaguepedia, with Riot's official stats. They cover CBLOL from 2018 to 2024
        and 2026, LTA South 2025, the 2026 CBLOL Cup and the promotion series of 2018 to 2020, 2026
        and 2027. There are also titles, final standings and each player's team history.
      </p>
      <dl class="about-data">
        <div>
          <dt>End of game</dt>
          <dd>Team and player stats, items, runes, summoner spells and drafts.</dd>
        </div>
        <div>
          <dt>To the second</dt>
          <dd>Kills, objectives, towers, levels, items bought and sold.</dd>
        </div>
        <div>
          <dt>Every minute</dt>
          <dd>Gold, XP, CS, damage and position of each player.</dd>
        </div>
      </dl>
    </section>

    <section aria-labelledby="questions" class="faq">
      <h2 id="questions" class="section-title">FAQ</h2>
      <FaqList :items="ABOUT_FAQ.en" />
    </section>

    <section aria-labelledby="code">
      <h2 id="code" class="section-title">Open source</h2>
      <p>
        The site, the API, the data pipeline and the evals are
        <a :href="GITHUB_URL" rel="noopener">on GitHub</a>.
      </p>
    </section>

    <div><a class="btn-hex" href="/en">Ask a question</a></div>
  </main>
</template>
