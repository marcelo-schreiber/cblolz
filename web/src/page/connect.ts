import { ADD_TO_CLAUDE } from "../config";
import type { Locale } from "../i18n";

export interface Step {
  title: string;
  text: string;
  /** Where the step happens. */
  link?: { text: string; href: string };
}

interface Words {
  title: string;
  lead: string;
  /** The button that opens Claude filled in, and the way to ChatGPT's steps. */
  add: string;
  toChatgpt: string;
  address: string;
  /** Checked with SQL (api/evals/mcp.toml): what happened inside the games, which the web does not
      answer. Assistants answer records and totals without calling Gume. */
  asking: { title: string; lead: string; questions: readonly string[] };
  /** One real answer, of the evals of 2027-01-01, and its game. */
  example: { question: string; answer: string; from: string; replay: string; href: string };
  claude: { title: string; steps: readonly Step[]; note: string };
  chatgpt: { title: string; steps: readonly Step[]; note: string };
  code: { title: string; text: string };
  know: { title: string; items: readonly { term: string; text: string }[] };
  privacy: string;
}

const CHATGPT = "https://chatgpt.com/plugins";

/** /conectar and /connect. The names of the buttons are those of the official guides, read on
    2027-01-01: support.claude.com (11175166) and developers.openai.com (guides/developer-mode). */
export const CONNECT: Record<Locale, Words> = {
  "pt-BR": {
    title: "Gume no Claude e no ChatGPT",
    lead: "Conecte o Gume ao assistente que você já usa e pergunte o que aconteceu dentro dos jogos do CBLOL. É grátis e não pede conta.",
    add: "Adicionar ao Claude",
    toChatgpt: "Usar no ChatGPT",
    address: "Endereço do servidor",
    asking: {
      title: "O que perguntar",
      lead: "O Gume tem cada abate e item comprado, no segundo exato, e a posição dos dez jogadores a cada minuto. Pergunte o que os sites de estatística não mostram.",
      questions: [
        "Onde no mapa o tinowns mais morre?",
        "Quem mais matou o brTT desde 2018, e quantas vezes?",
        "Qual mid abriu mais vantagem de ouro aos 15 minutos no CBLOL de 2026, com pelo menos 20 jogos?",
        "Com quantos minutos, em média, os atiradores fecham o primeiro Gume do Infinito em 2026?",
        "Que porcentagem das mortes do Robo em 2026 aconteceu na metade inimiga do mapa?",
      ],
    },
    example: {
      question: "Qual foi a maior virada em ouro de 2025?",
      answer:
        "Vivo Keyd Stars contra a RED Canids: a Keyd venceu depois de ficar 8.773 de ouro atrás aos 25 minutos.",
      from: "Resposta do GPT-6 Luna com o Gume conectado.",
      replay: "Assistir ao jogo",
      href: "/?jogo=LOLTMNT01_246503",
    },
    claude: {
      title: "No Claude",
      steps: [
        {
          title: "Abra o conector",
          text: "O link abre o Claude com o nome e o endereço do Gume já preenchidos.",
          link: { text: "Adicionar ao Claude", href: ADD_TO_CLAUDE },
        },
        {
          title: "Confirme",
          text: "Confira o endereço, clique em “Continue”, deixe “No sign-in” em “Sign-in method” e clique em “Add”.",
        },
        {
          title: "Ligue na conversa",
          text: "No botão “+” da conversa, abra “Connectors” e ative o Gume.",
        },
      ],
      note: "Se a tela não abrir preenchida, clique em “+ Add” e em “Add custom connector” e cole o endereço do servidor. O plano gratuito aceita um conector personalizado. Depois de adicionado, ele também funciona no app do celular.",
    },
    chatgpt: {
      title: "No ChatGPT",
      steps: [
        {
          title: "Adicione o servidor",
          text: "No navegador, clique em “+” e em “Add custom MCP server”.",
          link: { text: "Abrir os plugins do ChatGPT", href: CHATGPT },
        },
        {
          title: "Cole o endereço",
          text: "Ele vai em “Server URL”. Escolha “No authentication”, leia o aviso e clique em “Create as a plugin”.",
        },
        {
          title: "Chame na conversa",
          text: "Instale o Gume na sua lista de plugins. Depois digite “@” na conversa e escolha o Gume.",
        },
      ],
      note: "Se a opção não aparecer, seu plano ou sua empresa pode não permitir servidores personalizados.",
    },
    code: { title: "No Claude Code", text: "Rode este comando no terminal." },
    know: {
      title: "Bom saber",
      items: [
        {
          term: "Pode errar",
          text: "Quem escreve a consulta e a resposta é o seu assistente. Num teste com perguntas desse tipo, o GPT-6 Luna acertou 53 de 60. Nas que não usamos para ajustar o Gume, acertou 14 de 20.",
        },
        {
          term: "Só leitura",
          text: "O Gume lê a base de jogos e mais nada. Não vê seus arquivos nem suas conversas.",
        },
        {
          term: "Limite",
          text: "O servidor é gratuito e dividido entre todos. Se ele estiver ocupado, espere um minuto e peça de novo.",
        },
        {
          term: "Independente",
          text: "O Gume não é feito nem aprovado pela Riot Games, pela Anthropic ou pela OpenAI.",
        },
      ],
    },
    privacy: "O que fica guardado",
  },
  en: {
    title: "Gume in Claude and ChatGPT",
    lead: "Connect Gume to the assistant you already use and ask what happened inside the games of CBLOL, Brazil's top League of Legends league. It is free and needs no account.",
    add: "Add to Claude",
    toChatgpt: "Use it in ChatGPT",
    address: "Server address",
    asking: {
      title: "What to ask",
      lead: "Gume has every kill and item bought, to the second, and where the ten players stood each minute. Ask what stats sites do not show.",
      questions: [
        "Where on the map does tinowns die the most?",
        "Who has killed brTT the most since 2018, and how many times?",
        "Which mid had the biggest average gold lead at 15 minutes in CBLOL 2026, with at least 20 games?",
        "How many minutes in do bot laners finish their first Infinity Edge in 2026, on average?",
        "What share of Robo's deaths in 2026 happened in the enemy half of the map?",
      ],
    },
    example: {
      question: "What was the biggest gold comeback of 2025?",
      answer:
        "Vivo Keyd Stars against RED Canids: Keyd won after being 8,773 gold behind at 25 minutes.",
      from: "Answer by GPT-6 Luna with Gume connected, translated from Portuguese.",
      replay: "Watch the game",
      href: "/en?jogo=LOLTMNT01_246503",
    },
    claude: {
      title: "In Claude",
      steps: [
        {
          title: "Open the connector",
          text: "The link opens Claude with Gume's name and address already filled in.",
          link: { text: "Add to Claude", href: ADD_TO_CLAUDE },
        },
        {
          title: "Confirm",
          text: "Check the address, click “Continue”, leave “No sign-in” under “Sign-in method” and click “Add”.",
        },
        {
          title: "Turn it on in the chat",
          text: "In the chat's “+” button, open “Connectors” and turn Gume on.",
        },
      ],
      note: "If the form does not open filled in, click “+ Add”, then “Add custom connector”, and paste the server address. The free plan takes one custom connector. Once added, it also works in the phone app.",
    },
    chatgpt: {
      title: "In ChatGPT",
      steps: [
        {
          title: "Add the server",
          text: "In the browser, click “+”, then “Add custom MCP server”.",
          link: { text: "Open ChatGPT's plugins", href: CHATGPT },
        },
        {
          title: "Paste the address",
          text: "It goes in “Server URL”. Pick “No authentication”, read the warning and click “Create as a plugin”.",
        },
        {
          title: "Call it in the chat",
          text: "Install Gume from your list of plugins. Then type “@” in the chat and pick Gume.",
        },
      ],
      note: "If the option is missing, your plan or your company may not allow custom servers.",
    },
    code: { title: "In Claude Code", text: "Run this command in the terminal." },
    know: {
      title: "Good to know",
      items: [
        {
          term: "It can be wrong",
          text: "Your assistant writes the query and the answer. In a test with questions of this kind, GPT-6 Luna got 53 of 60 right. On those we did not tune Gume with, it got 14 of 20.",
        },
        {
          term: "Read only",
          text: "Gume reads the database of games and nothing else. It does not see your files or your chats.",
        },
        {
          term: "Limits",
          text: "The server is free and shared by everyone. If it is busy, wait a minute and ask again.",
        },
        {
          term: "Independent",
          text: "Gume is not made or approved by Riot Games, Anthropic or OpenAI.",
        },
      ],
    },
    privacy: "What is stored",
  },
};
