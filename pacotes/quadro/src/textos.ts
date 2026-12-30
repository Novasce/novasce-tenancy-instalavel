// As frases dos estados do Quadro, as mesmas do Tenancy web e do Mac.
import { vistoAs, type Fonte } from "@novasce/agora";
import type { Resultado } from "@novasce/tenancy";

export type EstadoDaArea = "carregando" | "cheio" | "vazio" | "sem-rede" | "erro" | "sem-permissao";

/** O que uma área mostra. Com algo já lido, a falha não apaga nada: a linha da leitura diz que está velho. */
export function estadoDaArea<T>(f: Fonte<T>, vazio: (v: T) => boolean): EstadoDaArea {
  if (f.valor !== null) {
    if (!vazio(f.valor)) return "cheio";
    if (f.estado === "ok" || f.estado === "carregando") return "vazio";
  }
  if (f.estado === "carregando" || f.estado === "nao-pede") return "carregando";
  if (f.estado === "rede") return "sem-rede";
  return f.estado === "sem-acesso" ? "sem-permissao" : "erro";
}

export const ERRO_CORPO = "Isso não quer dizer que não há nada: quer dizer que não deu para saber. Nada foi alterado.";
export const TEXTO_DO_ESTADO: Record<Exclude<EstadoDaArea, "carregando" | "cheio">, { titulo: string; texto: string }> = {
  vazio: { titulo: "Nenhum cartão com estes filtros", texto: "Tire um filtro ou limpe a busca para ver mais." },
  "sem-rede": { titulo: "Sem conexão", texto: "O Tenancy não foi alcançado. Quando a conexão voltar, a leitura volta sozinha." },
  erro: { titulo: "Não deu para carregar os cartões", texto: ERRO_CORPO },
  "sem-permissao": { titulo: "O Quadro não é do seu papel nesta linha.", texto: "Peça o acesso a quem administra a linha. Nada desta linha aparece para você enquanto isso." },
};

/** "Atualizado às 14h05", ou por que o que está na tela pode ter mudado. */
export function daLeitura(f: Fonte<unknown>, agora: number): { texto: string; velho: boolean } {
  const falhou = f.estado === "rede" || f.estado === "erro";
  if (f.lidoEm === null) return { texto: "", velho: false };
  if (!falhou) return { texto: `Atualizado ${vistoAs(f.lidoEm, agora)}`, velho: false };
  return { texto: `Lido ${vistoAs(f.lidoEm, agora)}: não deu para atualizar, pode ter mudado`, velho: true };
}

/** Por que um pedido não valeu. Só para o que a API recusou ou nem saiu: nada mudou. */
export function porQueNao(r: Resultado): string {
  switch (r.tipo) {
    case "rede":
      return "Sem conexão: nada foi enviado.";
    case "sem-acesso":
      return "O seu papel não alcança isso neste cartão. Nada foi alterado.";
    case "http":
      return r.status === 404 ? "O cartão não está mais ao seu alcance. Nada foi alterado." : `${frase(r.mensagem) || "O Tenancy não respondeu."} Nada foi alterado.`;
    default:
      return "Sua sessão venceu. Entre de novo: nada foi alterado.";
  }
}

function frase(m: string): string {
  const t = [...m.replace(/\s+/g, " ").trim()].slice(0, 200).join("");
  return !t || t.startsWith("<") ? "" : /[.!?]$/.test(t) ? t : `${t}.`;
}

/** Depois de mandar gravar, a resposta que não diz se gravou: a rede caiu ou o servidor falhou no meio. */
export const incerto = (r: Resultado): boolean => r.tipo === "rede" || (r.tipo === "http" && (r.status >= 500 || r.status === 408));
