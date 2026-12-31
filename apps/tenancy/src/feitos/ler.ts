// O que a IA fez nos últimos sete dias, lido do git das pastas das sessões e das notas.
// Só lê: nada se grava aqui, nem para guardar o que já se viu.
import { argumentosDoLog, lerFeitos, oQueVolta, situacaoDaPeca, type Feito, type OQueVolta, type Situacao } from "@novasce/registro";
import type { Bancada } from "../bancada/bancada";
import { repositorioDe } from "../bancada/repos";
import type { MaoDoHost } from "../mao/tipos";

export const DIAS_DO_REGISTRO = 7;
export const FEITOS_POR_PASTA = 200;
const DIA_MS = 86_400_000;
/** Quantos caminhos vão num pedido ao git: a linha do Windows acaba em 32 mil caracteres. */
const LETRAS_POR_PEDIDO = 12_000;
const PASTAS_POR_VEZ = 4;

export interface FeitoAqui extends Feito {
  /** A raiz da pasta onde o feito está agora; `null` quando ele só mora numa branch sem pasta aberta. */
  pasta: string | null;
  /** O repositório, para o nome na tela. */
  repo: string;
  situacoes: Situacao[];
  volta: OQueVolta;
}

export interface Registro {
  feitos: FeitoAqui[];
  /** As pastas em que o git não respondeu. */
  falhas: string[];
  /** Alguma pasta passou do limite: há mais do que se mostra. */
  cortou: boolean;
}

async function emPartes<T, R>(itens: T[], porVez: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const saida: R[] = [];
  for (let i = 0; i < itens.length; i += porVez) saida.push(...(await Promise.all(itens.slice(i, i + porVez).map(f))));
  return saida;
}

/** O identificador que cada arquivo teria no git, do jeito que está no disco; quem não existe não entra. */
export async function noDisco(mao: MaoDoHost, raiz: string, caminhos: string[]): Promise<Map<string, string>> {
  const arquivos = mao.arquivos.arquivos();
  const ha = await emPartes([...new Set(caminhos)], 40, async (c) => ((await arquivos.existe(`${raiz}/${c}`)) ? c : null));
  const lotes: string[][] = [];
  let letras = Infinity;
  for (const c of ha) {
    if (c === null) continue;
    if (letras + c.length > LETRAS_POR_PEDIDO) (lotes.push([]), (letras = 0));
    lotes.at(-1)!.push(c);
    letras += c.length + 3;
  }
  const ids = new Map<string, string>();
  const pedir = async (lote: string[]): Promise<void> => {
    const s = await mao.git(raiz, ["hash-object", "--", ...lote]);
    const linhas = s.saida.split("\n").filter(Boolean);
    if (s.codigo === 0 && linhas.length === lote.length) return lote.forEach((c, i) => void ids.set(c, linhas[i]));
    // Um só que não se lê derruba o lote: vai um por vez, e esse fica como "mudou".
    if (lote.length === 1) return void ids.set(lote[0], "não se lê");
    for (const c of lote) await pedir([c]);
  };
  for (const l of lotes) await pedir(l);
  return ids;
}

export async function lerRegistro(bancada: Bancada): Promise<Registro> {
  const mao = bancada.mao;
  const de = bancada.agora() - DIAS_DO_REGISTRO * DIA_MS;
  const pastas = [...new Set([mao.arquivos.brain(), ...bancada.sessoes().flatMap((s) => [s.pasta, ...(s.worktree ? [s.worktree.repo] : [])]), ...(await mao.arquivos.repos())])];
  const raizes = new Map<string, string>();
  await emPartes(pastas, PASTAS_POR_VEZ, async (p) => {
    const s = await mao.git(p, ["rev-parse", "--show-toplevel"]);
    const raiz = s.saida.trim();
    if (s.codigo === 0 && raiz) raizes.set(raiz, await repositorioDe(mao, raiz));
  });
  // A pasta principal vem antes dos worktrees dela: o feito que está nas duas volta na principal.
  const lista = [...raizes].map(([raiz, comum]) => ({ raiz, comum, repo: comum.replace(/\/\.git\/?$/, "") })).sort((a, b) => Number(b.raiz === b.repo) - Number(a.raiz === a.repo));
  const falhas: string[] = [];
  let cortou = false;
  const ler = async (raiz: string, ...onde: string[]): Promise<Feito[]> => {
    const s = await mao.git(raiz, argumentosDoLog(de, FEITOS_POR_PASTA, ...onde));
    // O repositório sem nenhum commit responde com erro, e não é falha.
    if (s.codigo !== 0) return (/does not have any commits|unknown revision|bad default revision/.test(s.erro) || falhas.push(raiz), []);
    if (s.saida.split("\u001e").length > FEITOS_POR_PASTA) cortou = true;
    return lerFeitos(s.saida);
  };
  const lidos = await emPartes(lista, PASTAS_POR_VEZ, async (p) => ({ ...p, feitos: await ler(p.raiz, "HEAD") }));
  const vistos = new Set<string>();
  const novos = (fs: Feito[]) => fs.filter((f) => !vistos.has(f.id) && vistos.add(f.id));
  const comPasta = lidos.map((p) => ({ ...p, feitos: novos(p.feitos) }));
  // As branches de sessão que ficaram sem pasta: o que a IA fez nelas aparece, sem Desfazer.
  const repos = new Map(lista.map((p) => [p.comum, p]));
  const soltos = (await emPartes([...repos.values()], PASTAS_POR_VEZ, async (p) => ({ p, feitos: await ler(p.raiz, "--branches=sessao-*") }))).flatMap(({ p, feitos }) =>
    novos(feitos).map((f): FeitoAqui => ({ ...f, pasta: null, repo: p.repo, situacoes: [], volta: oQueVolta([]) })),
  );
  const daPasta = await emPartes(comPasta, PASTAS_POR_VEZ, async (p) => {
    const ids = await noDisco(mao, p.raiz, p.feitos.flatMap((f) => f.pecas.flatMap((x) => (x.porAqui ? x.arquivos.map((a) => a.caminho) : []))));
    return p.feitos.map((f): FeitoAqui => {
      const situacoes = f.pecas.map((x) => situacaoDaPeca(x, (c) => ids.get(c) ?? null));
      return { ...f, pasta: p.raiz, repo: p.repo, situacoes, volta: oQueVolta(situacoes) };
    });
  });
  return { feitos: [...daPasta.flat(), ...soltos].sort((a, b) => b.em - a.em), falhas, cortou };
}
