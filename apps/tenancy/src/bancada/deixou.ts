// O que a sessão deixou para a pessoa: o que apareceu desde que ela abriu, para
// mandar, para olhar, para continuar e para juntar. Só lê, e só com a cara nova.
// Como na passagem, pode ter vindo de outra sessão aberta ao mesmo tempo: a folha diz isso.
import { pastasEm } from "@novasce/pastas";
import type { MaoDoHost } from "../mao/tipos";
import type { SessaoDaBancada, Worktree } from "./bancada";
import { brainDaPasta, passagemDe } from "./passagem";
import { retratoAoFechar } from "./repos";

/** O que já estava lá quando a sessão abriu. */
export interface AntesDaSessao {
  /** Os nomes das pastas em `envios/a-enviar`. */
  envios?: string[];
  /** Os arquivos de abrir que o git ainda não conhecia e o commit em que a pasta estava; sem git, nada. */
  arquivos?: { commit: string | null; soltos: string[] };
}

export interface OQueDeixou {
  /** null: o app não sabe separar o que é desta sessão. */
  mandar: string[] | null;
  /** Caminhos a partir da pasta da sessão. */
  olhar: string[] | null;
  continuar: string[] | null;
  juntar: { commits: number; branch: string } | null;
}

/** O que a pessoa abre e olha: página, documento, planilha, imagem e vídeo. Código e nota ficam de fora. */
const DE_ABRIR = /\.(html?|pdf|png|jpe?g|webp|gif|svg|csv|xlsx?|ods|docx?|odt|pptx?|odp|mp4)$/i;
const ESPERA_MS = 4_000;
/** Acima disto a comparação pesa mais do que ajuda, e a lista iria inteira para o banco. */
const MAXIMO_DE_SOLTOS = 2_000;

const nomes = (saida: string) => saida.split("\0").filter((n) => DE_ABRIR.test(n) && !/(^|\/)\./.test(n));

/** Uma pasta enorme não atrasa a sessão que está abrindo. */
async function comPrazo<T>(p: Promise<T>): Promise<T | undefined> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const prazo = new Promise<undefined>((r) => (relogio = setTimeout(() => r(undefined), ESPERA_MS)));
  return Promise.race([p.catch(() => undefined), prazo]).finally(() => clearTimeout(relogio));
}

async function soltosDe(mao: MaoDoHost, pasta: string): Promise<string[] | undefined> {
  const s = await mao.git(pasta, ["ls-files", "--others", "--exclude-standard", "-z"]);
  return s.codigo === 0 ? nomes(s.saida) : undefined;
}

async function arquivosAgora(mao: MaoDoHost, pasta: string): Promise<AntesDaSessao["arquivos"]> {
  const [soltos, commit] = await Promise.all([soltosDe(mao, pasta), mao.git(pasta, ["rev-parse", "--verify", "--quiet", "HEAD"])]);
  if (!soltos || soltos.length > MAXIMO_DE_SOLTOS) return undefined;
  const id = commit.saida.trim();
  return { commit: commit.codigo === 0 && /^[0-9a-f]{40,64}$/.test(id) ? id : null, soltos };
}

const enviosAgora = (mao: MaoDoHost, pasta: string) => Promise.resolve(pastasEm(mao.arquivos.arquivos(), `${brainDaPasta(mao, pasta)}/envios/a-enviar`));

export async function antesDaSessao(mao: MaoDoHost, pasta: string): Promise<AntesDaSessao> {
  const [envios, arquivos] = await Promise.all([comPrazo(enviosAgora(mao, pasta)), comPrazo(arquivosAgora(mao, pasta))]);
  return { envios, arquivos };
}

async function paraMandar(mao: MaoDoHost, s: SessaoDaBancada): Promise<string[] | null> {
  const antes = s.antes?.envios;
  return antes ? (await enviosAgora(mao, s.pasta)).filter((n) => !antes.includes(n)) : null;
}

async function paraOlhar(mao: MaoDoHost, s: SessaoDaBancada): Promise<string[] | null> {
  const antes = s.antes?.arquivos;
  if (!antes) return null;
  const [soltos, novos] = await Promise.all([
    soltosDe(mao, s.pasta),
    // O que ela criou e já gravou no git não está mais solto.
    antes.commit ? mao.git(s.pasta, ["diff", "--name-only", "--diff-filter=A", "--relative", "-z", antes.commit]) : null,
  ]);
  if (!soltos || (novos && novos.codigo !== 0)) return null;
  const velhos = new Set(antes.soltos);
  // O que está nas filas já aparece em Para mandar e em Para continuar.
  const naFila = ["envios", "continuar"].map((f) => `${brainDaPasta(mao, s.pasta)}/${f}/`);
  return [...new Set([...soltos, ...(novos ? nomes(novos.saida) : [])])]
    .filter((n) => !velhos.has(n) && !naFila.some((f) => `${s.pasta}/${n}`.startsWith(f)))
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
}

async function paraJuntar(mao: MaoDoHost, w: Worktree | undefined): Promise<OQueDeixou["juntar"]> {
  const commits = w ? (await retratoAoFechar(mao, w)).commitsForaDaMain : null;
  return w && commits ? { commits, branch: w.branch } : null;
}

export async function oQueDeixou(mao: MaoDoHost, s: SessaoDaBancada): Promise<OQueDeixou> {
  const naoSei = () => null;
  const [mandar, olhar, continuar, juntar] = await Promise.all([
    paraMandar(mao, s).catch(naoSei),
    paraOlhar(mao, s).catch(naoSei),
    passagemDe(mao, s),
    paraJuntar(mao, s.worktree).catch(naoSei),
  ]);
  return { mandar, olhar, continuar, juntar };
}

export function quantasDeixou(d: OQueDeixou | null): number {
  return d ? (d.mandar?.length ?? 0) + (d.olhar?.length ?? 0) + (d.continuar?.length ?? 0) + (d.juntar ? 1 : 0) : 0;
}
