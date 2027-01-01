// O Desfazer e o Refazer de um feito da IA. Cada arquivo se troca só se o texto dele ainda é
// o esperado, num pedido só da mão: o que a pessoa mexeu depois, até no meio do clique, fica.
// O git não muda: o commit continua na história, e a volta aparece como mudança por gravar.
import { apagarSeAinda, type Arquivos } from "@novasce/pastas";
import type { MaoDoHost } from "../mao/tipos";
import type { FeitoAqui } from "./ler";

/** A saída do git acaba em 4 MB: o arquivo que chega perto disso poderia vir cortado. */
export const MAIOR_QUE_VOLTA = 2_000_000;

export interface Voltou {
  /** Os arquivos que mudaram agora, e quais peças do feito eles são. */
  mexeu: string[];
  pecas: number[];
  /** Os que ficaram como estavam. */
  ficou: string[];
}

interface Troca {
  caminho: string;
  de: string | null;
  para: string | null;
}

/** O texto do arquivo naquele commit, como o git o poria no disco; `null` quando ele não volta inteiro como texto. */
async function textoEm(mao: MaoDoHost, raiz: string, commit: string, caminho: string): Promise<string | null> {
  const s = await mao.git(raiz, ["cat-file", "--filters", `${commit}:${caminho}`]);
  return s.codigo === 0 && s.saida.length <= MAIOR_QUE_VOLTA && !/[\0\uFFFD]/.test(s.saida) ? s.saida : null;
}

async function trocar(arquivos: Arquivos, raiz: string, t: Troca): Promise<boolean> {
  const caminho = `${raiz}/${t.caminho}`;
  if (t.para !== null) return arquivos.trocarDentro(raiz, caminho, t.de, t.para);
  return t.de !== null && apagarSeAinda(arquivos, raiz, caminho, t.de);
}

/** A peça inteira ou nada: quem muda de nome nasce no lugar novo antes de sair do velho. */
async function trocarPeca(arquivos: Arquivos, raiz: string, trocas: Troca[]): Promise<boolean> {
  const feitas: Troca[] = [];
  const ordem = [...trocas].sort((a, b) => Number(a.para === null) - Number(b.para === null));
  const voltar = async () => {
    for (const f of feitas.reverse()) await trocar(arquivos, raiz, { ...f, de: f.para, para: f.de });
  };
  try {
    for (const t of ordem) {
      if (!(await trocar(arquivos, raiz, t))) return (await voltar(), false);
      feitas.push(t);
    }
    return true;
  } catch (e) {
    await voltar();
    throw e;
  }
}

/** Só as peças que o botão prometeu; as outras nem se leem. */
export async function mexer(mao: MaoDoHost, f: FeitoAqui, acao: "desfazer" | "refazer"): Promise<Voltou> {
  const saida: Voltou = { mexeu: [], pecas: [], ficou: [] };
  const raiz = f.pasta;
  if (!raiz) return saida;
  const arquivos = mao.arquivos.arquivos();
  const alvo = acao === "desfazer" ? "como-a-ia-deixou" : "como-era-antes";
  for (const [i, p] of f.pecas.entries()) {
    if (f.situacoes[i] !== alvo) continue;
    const trocas: Troca[] = [];
    for (const a of p.arquivos) {
      const antes = a.antes === null ? null : f.pai === null ? undefined : ((await textoEm(mao, raiz, f.pai, a.caminho)) ?? undefined);
      const depois = a.depois === null ? null : ((await textoEm(mao, raiz, f.id, a.caminho)) ?? undefined);
      if (antes !== undefined && depois !== undefined) trocas.push(acao === "desfazer" ? { caminho: a.caminho, de: depois, para: antes } : { caminho: a.caminho, de: antes, para: depois });
    }
    const mexeu = trocas.length === p.arquivos.length && (await trocarPeca(arquivos, raiz, trocas).catch(() => false));
    (mexeu ? saida.mexeu : saida.ficou).push(p.arquivos.at(-1)!.caminho);
    if (mexeu) saida.pecas.push(i);
  }
  return saida;
}

/** O mesmo feito com só o que acabou de mudar, para o clique que volta atrás não tocar em mais nada. */
export const soOQueMudou = (f: FeitoAqui, v: Voltou, acao: "desfazer" | "refazer"): FeitoAqui => ({
  ...f,
  situacoes: f.pecas.map((_, i) => (v.pecas.includes(i) ? (acao === "desfazer" ? "como-era-antes" : "como-a-ia-deixou") : "mudou-depois")),
});

const arquivos = (n: number, um: string, varios: string) => `${n} ${n === 1 ? `arquivo ${um}` : `arquivos ${varios}`}`;

export function fraseDoResultado(v: Voltou, acao: "desfazer" | "refazer"): string {
  if (!v.mexeu.length) return "Nada mudou: os arquivos mudaram depois da leitura, ou não se leem como texto.";
  const fez = acao === "desfazer" ? arquivos(v.mexeu.length, "voltou ao que era", "voltaram ao que eram") : arquivos(v.mexeu.length, "refeito", "refeitos");
  const ficou = v.ficou.length ? ` ${arquivos(v.ficou.length, "ficou como estava", "ficaram como estavam")}: ${v.ficou.slice(0, 2).join(", ")}${v.ficou.length > 2 ? " e outros" : ""}.` : "";
  return `${fez}, sem commit.${ficou}`;
}
