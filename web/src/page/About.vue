<!-- /sobre (AboutEnglish.vue is /about): what the site does, for who wants to know more than the question box says. Written into
     sobre.html by the build and never run in the browser, so nothing here may need code. The
     pictures are screenshots of the site (public/sobre-*.webp), each with its phone version. -->
<script setup lang="ts">
import { GITHUB_URL } from "../config";
import { ABOUT_FAQ } from "./faq";
import FaqList from "./FaqList.vue";
import LanguageLink from "./LanguageLink.vue";

/** The questions behind the pictures. A tap on a picture opens what it shows, as its buttons look
    real: the chart's question is an example, with its answer ready, and the replay has its own link. */
const CHART_QUESTION = "Quantos títulos cada time ganhou desde 2022?";
const REPLAY_QUESTION = "Qual foi o jogo mais longo de 2026?";
/** A link to a play opens 5 s before it: this is the moment of the picture. */
const REPLAY = "/?jogo=LOLTMNT01_335992&t=1926";
const ask = (question: string) => `/?q=${encodeURIComponent(question)}`;
</script>

<template>
  <header class="topbar">
    <nav class="nav" aria-label="Principal">
      <a class="wordmark" href="/">cblolz</a>
      <span class="nav-links">
        <a href="/">Perguntar</a>
        <LanguageLink about />
        <a class="nav-github" :href="GITHUB_URL" rel="noopener">GitHub</a>
      </span>
    </nav>
  </header>
  <main class="about">
    <header>
      <h1 class="hero-title">Sobre o cblolz</h1>
      <p class="hero-lead">
        Você pergunta sobre o CBLOL em português e recebe uma resposta curta, com os dados que a
        sustentam.
      </p>
      <a class="btn-hex" href="/">Fazer uma pergunta</a>
    </header>

    <section aria-labelledby="graficos">
      <h2 id="graficos" class="section-title">Comparações viram gráfico</h2>
      <p>
        O gráfico vem junto com a resposta e pode ser baixado como imagem. A tabela fica na aba
        “Dados”, e “Compartilhar” cria um link para a resposta.
      </p>
      <figure>
        <figcaption>
          Exemplo de resposta para “<a :href="ask(CHART_QUESTION)">{{ CHART_QUESTION }}</a
          >”
        </figcaption>
        <a
          :href="ask(CHART_QUESTION)"
          tabindex="-1"
          aria-label="Abrir esta resposta"
          aria-describedby="imagem-grafico"
          ><picture>
            <source
              media="(max-width: 760px)"
              srcset="/sobre-grafico-celular.webp"
              width="724"
              height="1134"
            />
            <img
              id="imagem-grafico"
              class="about-shot"
              src="/sobre-grafico.webp"
              width="1840"
              height="1165"
              alt="Resposta do site: a LOUD tem 5 títulos desde 2022 e a FURIA tem 2. RED Canids, LØS, Vivo Keyd Stars e paiN Gaming têm 1 cada. Abaixo, um gráfico de barras com esses números."
            /> </picture
        ></a>
      </figure>
    </section>

    <section class="wide" aria-labelledby="replays">
      <div>
        <h2 id="replays" class="section-title">Assista ao jogo no mapa</h2>
        <p>
          Respostas sobre um jogo ou lance abrem o replay: o draft, as posições dos dez jogadores,
          os abates, os objetivos, os itens e a vantagem de ouro ao longo da partida.
        </p>
      </div>
      <figure>
        <figcaption>
          Exemplo de replay, da resposta para “<a :href="ask(REPLAY_QUESTION)">{{
            REPLAY_QUESTION
          }}</a
          >”
        </figcaption>
        <a
          :href="REPLAY"
          tabindex="-1"
          aria-label="Assistir a este replay"
          aria-describedby="imagem-replay"
          ><picture>
            <source
              media="(max-width: 999px)"
              srcset="/sobre-replay-celular.webp"
              width="744"
              height="1648"
            />
            <img
              id="imagem-replay"
              class="about-shot"
              src="/sobre-replay.webp"
              width="1848"
              height="1384"
              loading="lazy"
              alt="Replay de Leviatan contra paiN Gaming na Copa CBLOL 2026: placar no alto, mapa com os jogadores, lista de abates e controles."
            /> </picture
        ></a>
      </figure>
    </section>

    <section aria-labelledby="como-funciona">
      <h2 id="como-funciona" class="section-title">Como funciona</h2>
      <ol class="about-steps">
        <li>
          <h3>Você pergunta</h3>
          <p>Uma IA transforma a pergunta em uma consulta SQL.</p>
        </li>
        <li>
          <h3>O banco responde</h3>
          <p>O site confere se a consulta só lê dados e depois a executa no banco.</p>
        </li>
        <li>
          <h3>A IA escreve</h3>
          <p>O texto sai das linhas encontradas, que aparecem junto para você conferir.</p>
        </li>
      </ol>
    </section>

    <section aria-labelledby="dados">
      <h2 id="dados" class="section-title">O que há nos dados</h2>
      <p>
        Os dados vêm do Leaguepedia, com as estatísticas oficiais da Riot. Cobrem o CBLOL de 2018 a
        2024 e de 2026, a LTA Sul 2025, a Copa CBLOL 2026 e as promoções de 2018 a 2020, 2026 e
        2027. Há também títulos, colocações finais e a história de cada jogador nos times.
      </p>
      <dl class="about-data">
        <div>
          <dt>Fim de jogo</dt>
          <dd>Números de times e jogadores, itens, runas, feitiços e draft.</dd>
        </div>
        <div>
          <dt>No segundo exato</dt>
          <dd>Abates, objetivos, torres, níveis, compras e vendas de itens.</dd>
        </div>
        <div>
          <dt>A cada minuto</dt>
          <dd>Ouro, XP, CS, dano e posição de cada jogador.</dd>
        </div>
      </dl>
    </section>

    <section aria-labelledby="perguntas" class="faq">
      <h2 id="perguntas" class="section-title">Perguntas frequentes</h2>
      <FaqList :items="ABOUT_FAQ['pt-BR']" />
    </section>

    <section aria-labelledby="codigo">
      <h2 id="codigo" class="section-title">Código aberto</h2>
      <p>
        O site, a API e o tratamento dos dados estão
        <a :href="GITHUB_URL" rel="noopener">no GitHub</a>.
      </p>
    </section>

    <div><a class="btn-hex" href="/">Fazer uma pergunta</a></div>
  </main>
</template>
