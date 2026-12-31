// As frases dos estados e das recusas das Mensagens.
import { vistoAs, type EstadoDaFonte } from "@novasce/agora";
import type { Resultado } from "@novasce/tenancy";

/** Uma leitura e o que ela trouxe. `motivo` é o porquê da falta de acesso. */
export interface Fonte<T> {
  estado: EstadoDaFonte;
  valor: T | null;
  lidoEm: number | null;
  motivo?: string;
}
export const POR_LER = { estado: "carregando", valor: null, lidoEm: null } as const;

export const MENSAGEM_MAX = 4000;
export const FORA_DO_ALCANCE = "Esta conversa não está mais ao seu alcance. Quem administra sabe dizer.";
export const DUVIDA = "Não dá para saber se a mensagem foi gravada: a resposta não chegou. Leia de novo antes de mandar outra vez.";
export const GRAVOU = "A mensagem foi gravada.";
export const JA_FOI = "A mensagem já foi enviada. O texto mudou enquanto ela ia e ficou inteiro na caixa: confira antes de mandar.";
export const NAO_GRAVOU = "A mensagem não foi gravada. O texto continua na caixa.";
export const NAO_ACHOU = "A mensagem não está entre as que dá para ler aqui. Pode mandar de novo: a mesma mensagem não entra duas vezes.";
export const SEM_ACESSO = "O seu papel não alcança as Mensagens. Peça o acesso a quem administra.";
/** O que não quer dizer: a falha nunca passa por "não há nada". */
export const NAO_DEU = "Isso não quer dizer que não há mensagens: quer dizer que não deu para ler. Tente de novo.";
export const SEM_REDE = "O Tenancy não foi alcançado. Quando a conexão voltar, a leitura volta sozinha.";

const DO_CODIGO: Record<string, string> = {
  MODULO_DESLIGADO: "As Mensagens não estão ligadas na sua empresa. Quem administra pode ligar.",
  AREA_DA_CASA: "As Mensagens são da empresa inteira, e o seu acesso é a uma linha.",
  SEM_ORGANIZACAO: "O Tenancy não soube dizer qual é a sua empresa. Fale com quem administra.",
};
/** Por que a API disse 403. A pessoa continua na conta. */
export const motivoDo403 = (codigo: string | null | undefined): string => (codigo && Object.hasOwn(DO_CODIGO, codigo) ? DO_CODIGO[codigo] : SEM_ACESSO);

/** A fonte depois de uma resposta. A falha guarda o que já estava lido; perder o acesso, não. */
export function depois<T>(antes: Fonte<T>, r: Resultado, ler: (corpo: string) => T | null, agora: number): Fonte<T> {
  if (r.tipo === "ok") {
    const valor = ler(r.corpo);
    return valor === null ? { ...antes, estado: "erro" } : { estado: "ok", valor, lidoEm: agora };
  }
  if (r.tipo === "sem-acesso") return { estado: "sem-acesso", valor: null, lidoEm: null, motivo: motivoDo403(r.codigo) };
  if (r.tipo === "http" && r.status === 404) return { estado: "sem-acesso", valor: null, lidoEm: null, motivo: FORA_DO_ALCANCE };
  return { ...antes, estado: r.tipo === "rede" ? "rede" : "erro" };
}

/** "Atualizado às 14h05", ou por que o que está na tela pode ter mudado e o que fazer. */
export function daLeitura(f: Fonte<unknown>, agora: number): { texto: string; velho: boolean } {
  if (f.lidoEm === null) return { texto: "", velho: false };
  const quando = vistoAs(f.lidoEm, agora);
  if (f.estado === "rede") return { texto: `Sem conexão. Lido ${quando}, pode ter mudado`, velho: true };
  if (f.estado === "erro") return { texto: `Não deu para atualizar. Lido ${quando}, pode ter mudado`, velho: true };
  return { texto: `Atualizado ${quando}`, velho: false };
}

/** Depois de mandar gravar, a resposta que não diz se gravou: a rede caiu, o servidor falhou no meio ou a sessão trocou. */
export const incerto = (r: Resultado): boolean => r.tipo === "rede" || r.tipo === "sem-sessao" || (r.tipo === "http" && (r.status >= 500 || r.status === 408));

/** Por que a mensagem não foi. Só para o que a API recusou. */
export function porQueNao(r: Resultado): string {
  const porque = () => {
    if (r.tipo === "sem-acesso") return motivoDo403(r.codigo);
    if (r.tipo !== "http") return "Sua sessão venceu. Entre de novo.";
    if (r.status === 404) return FORA_DO_ALCANCE;
    if (r.status === 429) return "Muitas mensagens em pouco tempo. Espere um minuto e mande de novo.";
    const t = [...r.mensagem.replace(/\s+/g, " ").trim()].slice(0, 200).join("");
    return !t || t.startsWith("<") ? "O Tenancy recusou a mensagem." : /[.!?]$/.test(t) ? t : `${t}.`;
  };
  return `${porque()} Nada foi enviado.`;
}
