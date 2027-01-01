import type { Locale } from "../i18n";

interface Words {
  title: string;
  lead: string;
  updated: string;
  sections: readonly { id: string; title: string; items: readonly (readonly [string, string])[] }[];
  ask: { title: string; text: string; link: string };
}

/** /privacidade and /privacy. What it says must be what the code does (docs/SECURITY.md, "What is
    stored"): change both, and the date, with anything that stores or sends more. */
export const PRIVACY: Record<Locale, Words> = {
  "pt-BR": {
    title: "Privacidade",
    lead: "O cblolz não tem cadastro, cookies nem anúncios, e não vende dados. Esta página diz o que fica guardado e quem mais recebe algo.",
    updated: "Atualizada em 1º de janeiro de 2027.",
    sections: [
      {
        id: "site",
        title: "No site",
        items: [
          [
            "Perguntas",
            "O servidor registra o começo da pergunta, se ela foi respondida, o horário e o custo. Se algo dá errado, registra também a consulta ou o trecho da resposta que falhou. No lugar do seu IP fica um código que não permite recuperá-lo. O registro dura cerca de 7 dias.",
          ],
          [
            "Inteligência artificial",
            "A pergunta vai para a EmpirioLabs AI, que gera a resposta. Se você continuar a conversa, vão também até duas perguntas e respostas anteriores. Não escreva dados pessoais.",
          ],
          [
            "Certa ou errada",
            "Se você avaliar uma resposta, guardamos a avaliação, o comentário, a pergunta e a resposta até revisarmos. Para limitar o uso, um código do dia fica no lugar do seu IP e é apagado quando o dia acaba.",
          ],
          [
            "Compartilhar",
            "Uma resposta compartilhada fica guardada, com a pergunta, para quem tem o link. Não guardamos quem compartilhou.",
          ],
          [
            "Histórico",
            "Suas conversas ficam só neste navegador. “Apagar histórico” remove todas.",
          ],
        ],
      },
      {
        id: "assistentes",
        title: "No Claude e no ChatGPT",
        items: [
          [
            "O que chega aqui",
            "A consulta que o assistente escreveu, não a sua conversa. Ela roda e não fica guardada. Se falhar, registramos apenas o tipo do erro. O assistente pode mandar junto dados como idioma e cidade aproximada, que não usamos nem guardamos.",
          ],
          [
            "Limite de uso",
            "Para aplicar o limite, o endereço de quem chama fica só na memória do servidor, por um tempo. O ChatGPT também envia um código anônimo seu, que trocamos por outro e também fica só na memória.",
          ],
          [
            "Contagem",
            "Contamos quantas conversas e consultas houve e, no ChatGPT, quantas pessoas no dia, sem saber quem são.",
          ],
          [
            "Seu assistente",
            "A conversa em si segue as regras da Anthropic, da OpenAI ou de quem faz o assistente que você usa.",
          ],
        ],
      },
      {
        id: "servicos",
        title: "Serviços que o site usa",
        items: [
          [
            "Hospedagem",
            "Netlify, Render e Cloudflare entregam o site e recebem seu IP, como qualquer servidor na internet.",
          ],
          ["Visitas", "O Cloudflare Web Analytics conta as visitas, sem cookies."],
          [
            "Imagens do jogo",
            "Os ícones e o mapa vêm do servidor da Riot Games, que recebe seu IP quando você abre um replay ou um mapa de calor.",
          ],
        ],
      },
    ],
    ask: {
      title: "Pedidos e dúvidas",
      text: "Para apagar uma resposta compartilhada ou uma avaliação, ou tirar uma dúvida, abra um pedido no GitHub. Ele é público, então não coloque dados pessoais.",
      link: "Abrir um pedido no GitHub",
    },
  },
  en: {
    title: "Privacy",
    lead: "cblolz has no accounts, cookies or ads, and sells no data. This page says what is stored and who else gets something.",
    updated: "Updated on January 1, 2027.",
    sections: [
      {
        id: "site",
        title: "On the site",
        items: [
          [
            "Questions",
            "The server logs the start of the question, whether it was answered, the time and the cost. If something goes wrong, it also logs the query or the part of the answer that failed. In place of your IP there is a code that cannot be turned back into it. The log lasts about 7 days.",
          ],
          [
            "Artificial intelligence",
            "The question goes to EmpirioLabs AI, which generates the answer. If you go on with the conversation, up to two earlier questions and answers go too. Leave personal data out.",
          ],
          [
            "Right or wrong",
            "If you rate an answer, we keep the rating, the comment, the question and the answer until we review them. To limit use, a code of the day stands for your IP and is deleted when the day ends.",
          ],
          [
            "Sharing",
            "A shared answer is kept, with its question, for whoever has the link. We do not keep who shared it.",
          ],
          ["History", "Your conversations stay in this browser. “Clear history” removes them all."],
        ],
      },
      {
        id: "assistants",
        title: "In Claude and ChatGPT",
        items: [
          [
            "What gets here",
            "The query your assistant wrote, not your chat. It runs and is not kept. If it fails, we log only the kind of error. The assistant may send details along, such as language and approximate city, which we neither use nor keep.",
          ],
          [
            "Limits",
            "To apply the limits, the caller's address stays only in the server's memory, for a while. ChatGPT also sends an anonymous code of yours, which we swap for another and also keep only in memory.",
          ],
          [
            "Counts",
            "We count how many chats and queries there were and, on ChatGPT, how many people a day, without knowing who they are.",
          ],
          [
            "Your assistant",
            "The chat itself follows the rules of Anthropic, OpenAI or whoever makes the assistant you use.",
          ],
        ],
      },
      {
        id: "services",
        title: "Services the site uses",
        items: [
          [
            "Hosting",
            "Netlify, Render and Cloudflare deliver the site and get your IP, like any server on the internet.",
          ],
          ["Visits", "Cloudflare Web Analytics counts visits, without cookies."],
          [
            "Game images",
            "Icons and the map come from Riot Games' server, which gets your IP when you open a replay or a heat map.",
          ],
        ],
      },
    ],
    ask: {
      title: "Requests and questions",
      text: "To delete a shared answer or a rating, or to ask something, open an issue on GitHub. It is public, so leave personal data out.",
      link: "Open an issue on GitHub",
    },
  },
};
