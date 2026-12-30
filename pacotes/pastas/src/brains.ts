// De onde vêm as filas: a casa, os espaços e os outros brains da tabela que o
// `_meta/grupos.md` aponta na linha `Brains:`. Só leitura do que está no disco.
import type { Arquivos } from "./arquivos";
import { normalizarPasta, textoOuNada } from "./continuar";
import { ARQUIVO_DOS_GRUPOS, caminhoDosBrains, lerGrupos } from "./grupos";
import { nomeDe, paiDe } from "./nome";

export interface BrainDaFila {
  nome: string;
  pasta: string;
}

/** A primeira tabela do Markdown com as colunas "Brain" e "Pasta". */
export function lerTabelaDosBrains(texto: string): BrainDaFila[] {
  const saida: BrainDaFila[] = [];
  let colunas: { nome: number; pasta: number } | null = null;
  for (const linha of texto.split(/\r?\n/)) {
    const t = linha.trim();
    if (!t.startsWith("|")) {
      if (colunas) break;
      continue;
    }
    const celulas = t.replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/^`+|`+$/g, "").trim());
    if (!colunas) {
      const nomes = celulas.map((c) => c.toLowerCase());
      if (nomes.includes("brain") && nomes.includes("pasta")) colunas = { nome: nomes.indexOf("brain"), pasta: nomes.indexOf("pasta") };
      continue;
    }
    const nome = celulas[colunas.nome];
    const pasta = celulas[colunas.pasta];
    if (nome && pasta && !/^:?-+:?$/.test(pasta)) saida.push({ nome, pasta });
  }
  return saida;
}

export async function montarBrains(arquivos: Arquivos, p: { brain: string; espacos: string[]; home: string }): Promise<BrainDaFila[]> {
  const casa = await normalizarPasta(arquivos, p.brain, p.home);
  const lidos: BrainDaFila[] = [];
  const onde = caminhoDosBrains(lerGrupos((await textoOuNada(arquivos, casa, `${casa}/${ARQUIVO_DOS_GRUPOS}`)) ?? ""));
  if (onde) {
    for (const b of lerTabelaDosBrains((await textoOuNada(arquivos, casa, `${casa}/${onde}`)) ?? "")) {
      if (/^(~?\/|[A-Za-z]:[\\/])/.test(b.pasta)) lidos.push({ nome: b.nome, pasta: await normalizarPasta(arquivos, b.pasta.replace(/\\/g, "/"), p.home) });
    }
  }
  const nomeDaTabela = (pasta: string) => lidos.find((b) => b.pasta === pasta)?.nome ?? nomeDe(pasta);
  const saida: BrainDaFila[] = [];
  for (const pasta of [casa, ...(await Promise.all(p.espacos.map((e) => normalizarPasta(arquivos, e, p.home))))])
    if (!saida.some((b) => b.pasta === pasta)) saida.push({ nome: nomeDaTabela(pasta), pasta });
  const daqui = saida.map((b) => b.pasta);
  for (const b of lidos) {
    if (saida.some((x) => x.pasta === b.pasta)) continue;
    // Um clone dentro da casa (ou a pasta que a contém) mostraria a mesma fila duas vezes.
    if (daqui.some((x) => b.pasta.startsWith(`${x}/`) || x.startsWith(`${b.pasta}/`))) continue;
    if (await temFila(arquivos, b.pasta)) saida.push(b);
  }
  return saida;
}

async function temFila(arquivos: Arquivos, pasta: string): Promise<boolean> {
  if (!paiDe(pasta)) return false;
  return (await arquivos.listar(pasta)).some((e) => e.pasta && (e.nome === "continuar" || e.nome === "envios"));
}
