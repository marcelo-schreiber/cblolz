<!-- The only explanatory section: one or two short plain sentences per answer. It names the covered
     tournaments: change them with the data. -->
<script setup lang="ts">
import { ref } from "vue";

/** Under an answer: one quiet line that opens. */
defineProps<{ folded: boolean }>();
const open = ref(false);
</script>

<template>
  <aside class="faq" :class="{ frame: !folded }" aria-labelledby="faq-title">
    <h2 id="faq-title" :class="{ 'section-title': !folded, 'faq-fold': folded }">
      <button
        v-if="folded"
        class="btn-link"
        type="button"
        :aria-expanded="open"
        @click="open = !open"
      >
        Perguntas frequentes
      </button>
      <template v-else>Perguntas frequentes</template>
    </h2>
    <div v-show="!folded || open" class="faq-list">
      <details class="disclosure">
        <summary>O que dá para perguntar?</summary>
        <div class="disclosure-body">
          <p>
            CBLOL de 2018 a 2026, LTA Sul 2025, Copa CBLOL 2026 e as promoções: jogadores, times,
            campeões, draft, itens, objetivos e o jogo minuto a minuto. Antes de 2018, ainda não.
          </p>
        </div>
      </details>
      <details class="disclosure">
        <summary>Tem gráficos e replays?</summary>
        <div class="disclosure-body">
          <p>
            Comparações entre times ou anos costumam vir com gráfico. Respostas sobre um jogo ou um
            lance têm um botão para assistir ao replay, com mapa, abates e ouro.
          </p>
        </div>
      </details>
      <details class="disclosure">
        <summary>Por que aparece 2027?</summary>
        <div class="disclosure-body">
          <p>É a promoção que vale vaga em 2027, jogada em 2026.</p>
        </div>
      </details>
      <details class="disclosure">
        <summary>De onde vêm os dados?</summary>
        <div class="disclosure-body">
          <p>Do Leaguepedia, com as estatísticas oficiais da Riot.</p>
        </div>
      </details>
      <details class="disclosure">
        <summary>A resposta pode estar errada?</summary>
        <div class="disclosure-body">
          <p>Pode: uma IA monta a consulta. Confira a tabela e as suposições.</p>
        </div>
      </details>
      <details class="disclosure">
        <summary>Por que demorou?</summary>
        <div class="disclosure-body">
          <p>O servidor gratuito dorme sem uso e leva uns 40 segundos para acordar.</p>
        </div>
      </details>
      <details class="disclosure">
        <summary>Tem limite de perguntas?</summary>
        <div class="disclosure-body">
          <p>5 por minuto e 30 por hora.</p>
        </div>
      </details>
      <details class="disclosure">
        <summary>O que fica guardado?</summary>
        <div class="disclosure-body">
          <p>
            Suas perguntas e respostas ficam só neste navegador. O servidor registra a pergunta, que
            vai ao serviço de IA, e o IP cifrado; avaliações ficam sem IP. As visitas são contadas
            pela Cloudflare, sem cookies. Não escreva dados pessoais.
          </p>
        </div>
      </details>
    </div>
  </aside>
</template>
