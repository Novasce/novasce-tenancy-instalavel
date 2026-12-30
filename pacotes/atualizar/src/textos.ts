// O que a tela diz em cada ponto da atualização. Sem número de versão.
import type { EstadoDaAtualizacao, Falha } from "./regra";

export interface Texto {
  titulo: string;
  texto: string;
}

const DAS_FALHAS: Record<Falha, Texto> = {
  "sem-rede": { titulo: "Sem conexão.", texto: "Nada foi trocado. Tente de novo quando a rede voltar." },
  origem: { titulo: "A versão nova foi recusada.", texto: "O pacote não passou na conferência de origem: a assinatura da Novasce não confere. Nada foi trocado." },
  permissao: { titulo: "A versão nova pede mais permissões ao sistema.", texto: "Atualize pela loja do sistema, que mostra o que muda. Nada foi trocado." },
  negada: { titulo: "O sistema não deixou o app se atualizar.", texto: "Atualize pela loja do sistema. Nada foi trocado." },
  resposta: { titulo: "O canal das versões não respondeu direito.", texto: "Nada foi trocado. Tente de novo mais tarde." },
  instalar: { titulo: "A versão nova não entrou.", texto: "O app continua na versão de antes. As sessões já foram encerradas." },
};

export function hora(em: number, fuso?: string): string {
  const [h, m] = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: fuso }).format(em).split(":");
  return `${h}h${m}`;
}

export function textoDaAtualizacao(e: EstadoDaAtualizacao, fuso?: string): Texto {
  const aoLado = e.modo === "ao-lado";
  switch (e.fase) {
    case "sem-canal":
      return { titulo: "Esta montagem não recebe versões novas.", texto: "Ela veio sem o canal da Novasce. Para receber, instale o Tenancy pelo canal." };
    case "nao-conferida":
      return { titulo: "Ainda não procurei versão nova.", texto: "O app procura sozinho ao abrir e a cada 6 horas." };
    case "conferindo":
      return { titulo: "Procurando versão nova…", texto: "Nada muda enquanto isso." };
    case "em-dia":
      return { titulo: "O Tenancy está em dia.", texto: e.conferidaEm === null ? "" : `Conferido às ${hora(e.conferidaEm, fuso)}.` };
    case "disponivel":
      return { titulo: "Há uma versão nova.", texto: aoLado ? "Ela fica ao lado da aberta e vale quando você reabrir. Nenhuma sessão fecha agora." : "Ela ainda não baixou. Baixar não fecha nada." };
    case "baixando":
      return { titulo: "Baixando a versão nova…", texto: `${e.parte === null ? "" : `${Math.floor(e.parte * 100)}%. `}Pode continuar trabalhando: nada fecha.` };
    case "pronta":
      return { titulo: "A versão nova está pronta.", texto: aoLado ? "Vale quando você reabrir o Tenancy." : "Entra quando você fechar e atualizar." };
    case "falhou":
      return DAS_FALHAS[e.falha ?? "resposta"];
  }
}
