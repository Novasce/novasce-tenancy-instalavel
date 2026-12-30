// Os grupos de sessões: `_meta/grupos.md` do brain, a mesma lista que o Tenancy
// para Mac lê e grava (CP-GRP). Cada linha fica com o texto que veio: o app só
// troca a que a pessoa mudou, e a que ele não conhece passa intacta.
import { alterarDentro, ForaDaRaiz, type Arquivos } from "./arquivos";

export const ARQUIVO_DOS_GRUPOS = "_meta/grupos.md";
/** A ordem de abrir de `continuar/`, que usa os mesmos nomes nos `## `. */
export const ARQUIVO_DA_ORDEM = "continuar/a-continuar/ORDEM.txt";
/** Guarda só correções que mandam para fora de todo grupo: não é grupo. */
export const SEM_GRUPO = "Geral / brain";

export interface Grupo {
  nome: string;
  /** As linhas dele, como estão no arquivo. */
  linhas: string[];
}

export interface ListaDeGrupos {
  cabecalho: string[];
  grupos: Grupo[];
}

export interface RegraDoGrupo {
  nome: string;
  titulo: string;
  repos: string;
  pastas: string;
  larga: boolean;
  especificaCom: string | null;
}

export interface CorrecaoDoGrupo {
  tipo: "repo" | "titulo" | "sessao";
  valor: string;
}

/** Minúsculas e sem acento, como as regras comparam. */
function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
}

const tituloDaSecao = (linha: string): string | null => {
  const t = linha.trim();
  return t.startsWith("## ") ? t.slice(3).trim() : null;
};

export function lerGrupos(texto: string): ListaDeGrupos {
  const lista: ListaDeGrupos = { cabecalho: [], grupos: [] };
  let atual: Grupo | null = null;
  const linhas = texto.split("\n");
  if (linhas.at(-1) === "") linhas.pop();
  for (const bruta of linhas) {
    const linha = bruta.replace(/\r$/, "");
    const nome = tituloDaSecao(linha);
    if (nome !== null) {
      // Nome repetido (dois gravaram a mesma seção): as linhas se juntam na primeira.
      atual = lista.grupos.find((g) => g.nome === nome) ?? null;
      if (!atual) lista.grupos.push((atual = { nome, linhas: [] }));
    } else if (!atual) lista.cabecalho.push(linha);
    else if (linha.trim() || atual.linhas.length) atual.linhas.push(linha);
  }
  for (const g of lista.grupos) while (g.linhas.at(-1) === "") g.linhas.pop();
  while (lista.cabecalho.at(-1)?.trim() === "") lista.cabecalho.pop();
  return lista;
}

export function textoDosGrupos(lista: ListaDeGrupos): string {
  const cabecalho = lista.cabecalho.length ? [...lista.cabecalho, ""] : [];
  return [...cabecalho, ...lista.grupos.flatMap((g) => [`## ${g.nome}`, ...g.linhas, ""])].join("\n");
}

/** A chave e o valor de uma linha `chave: valor`, com ou sem o `- ` na frente. */
function partes(linha: string): { chave: string; nome: string; valor: string } | null {
  const t = linha.trim().replace(/^- /, "");
  const i = t.indexOf(":");
  if (i < 0) return null;
  const nome = t.slice(0, i).trim();
  return { chave: norm(nome).trim(), nome, valor: t.slice(i + 1).trim() };
}

const LISTAS = ["palavras", "repos", "pastas"] as const;
const DO_TOPO = ["cor", "produto", "artigo"];
const CORRECOES: Record<string, CorrecaoDoGrupo["tipo"]> = { "corrige repo": "repo", "corrige titulo": "titulo", "corrige sessao": "sessao" };
const ehRegra = (chave: string) => chave === "regra" || chave.startsWith("regra ");

const valorDe = (g: Grupo, chave: string): string | null => {
  for (const l of g.linhas) {
    const p = partes(l);
    if (p?.chave === chave) return p.valor;
  }
  return null;
};
export const corDoGrupo = (g: Grupo) => valorDe(g, "cor");
export const produtoDoGrupo = (g: Grupo) => valorDe(g, "produto");
export const artigoDoGrupo = (g: Grupo) => valorDe(g, "artigo");

const itensDe = (g: Grupo, chave: string): string[] =>
  g.linhas.flatMap((l) => {
    const p = partes(l);
    return p?.chave === chave
      ? p.valor
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean)
      : [];
  });

/** As listas simples viram uma regra com o nome do grupo; o que é especial sai escapado como no Mac. */
function regraDasListas(g: Grupo): RegraDoGrupo | null {
  const alternativas = (chave: string, borda: string) => {
    const xs = itensDe(g, chave).map((x) => norm(x).replace(/[*?+[(){}^$|\\./]/g, "\\$&"));
    return xs.length ? `${borda}(?:${xs.join("|")})` : "";
  };
  if (!LISTAS.some((k) => itensDe(g, k).length)) return null;
  return { nome: g.nome, titulo: alternativas("palavras", "\\b"), repos: alternativas("repos", ""), pastas: alternativas("pastas", ""), larga: false, especificaCom: null };
}

const CAMPO = /(t[ií]tulo|repos|pastas|espec[ií]fica com)\s+`([^`]*)`/gi;

function regraDaLinha(p: { nome: string; valor: string }): RegraDoGrupo {
  const r: RegraDoGrupo = { nome: p.nome.slice("regra".length).trim(), titulo: "", repos: "", pastas: "", larga: false, especificaCom: null };
  for (const [, campo, valor] of p.valor.matchAll(CAMPO)) {
    const chave = norm(campo);
    if (chave === "titulo" || chave === "repos" || chave === "pastas") r[chave] = valor;
    else r.especificaCom = valor;
  }
  // "larga" fora das crases: um padrão pode ter a palavra.
  r.larga = norm(p.valor.replace(CAMPO, "")).split(/[^\p{L}]+/u).includes("larga");
  return r;
}

/** As regras na ordem: a das listas simples primeiro, depois cada `regra`. */
export function regrasDoGrupo(g: Grupo): RegraDoGrupo[] {
  const daLista = regraDasListas(g);
  const escritas = g.linhas.flatMap((l) => {
    const p = partes(l);
    return p && ehRegra(p.chave) ? [regraDaLinha(p)] : [];
  });
  return daLista ? [daLista, ...escritas] : escritas;
}

export const correcoesDoGrupo = (g: Grupo): CorrecaoDoGrupo[] =>
  g.linhas.flatMap((l) => {
    const p = partes(l);
    return p && Object.hasOwn(CORRECOES, p.chave) ? [{ tipo: CORRECOES[p.chave], valor: p.valor }] : [];
  });

export const nomesDosGrupos = (l: ListaDeGrupos): string[] => l.grupos.map((g) => g.nome).filter((n) => n !== SEM_GRUPO);
const grupoDe = (l: ListaDeGrupos, nome: string) => l.grupos.find((g) => g.nome === nome);

/** Onde está a tabela dos brains, pela linha `Brains:` do cabeçalho. */
export function caminhoDosBrains(l: ListaDeGrupos): string | null {
  const linha = l.cabecalho.map((x) => x.trim()).find((x) => norm(x).startsWith("brains:"));
  return linha?.slice("brains:".length).trim().replace(/^`+|`+$/g, "") || null;
}

function compilar(l: ListaDeGrupos): { repos: { grupo: string; padrao: RegExp }[]; avisos: string[] } {
  const repos: { grupo: string; padrao: RegExp }[] = [];
  const avisos: string[] = [];
  for (const g of l.grupos)
    for (const r of regrasDoGrupo(g))
      for (const [onde, texto] of [["título", r.titulo], ["repos", r.repos], ["pastas", r.pastas]]) {
        if (!texto) continue;
        try {
          const padrao = new RegExp(texto);
          if (onde === "repos") repos.push({ grupo: g.nome, padrao });
        } catch {
          avisos.push(`${g.nome}, regra ${r.nome}: o padrão de ${onde} não vale`);
        }
      }
  return { repos, avisos };
}

/** Os padrões que não compilam: ficam de fora, e a tela diz quais. */
export const avisosDosGrupos = (l: ListaDeGrupos): string[] => compilar(l).avisos;

/** O grupo de um repositório pelo nome: a correção primeiro, depois a primeira regra que casa. */
export function grupoDoRepo(l: ListaDeGrupos, repo: string): string | null {
  const r = norm(repo);
  if (!r) return null;
  const corrigido = l.grupos.find((g) => correcoesDoGrupo(g).some((c) => c.tipo === "repo" && c.valor === r));
  return corrigido?.nome ?? compilar(l).repos.find((x) => x.padrao.test(r))?.grupo ?? null;
}

// As mudanças: cada uma devolve a lista nova, ou a mesma quando não vale.

const nomeLimpo = (nome: string) => nome.replace(/[\r\n]+/g, " ").trim();
const trocarGrupo = (l: ListaDeGrupos, nome: string, f: (g: Grupo) => Grupo): ListaDeGrupos => ({ ...l, grupos: l.grupos.map((g) => (g.nome === nome ? f(g) : g)) });

/** Uma linha de cada: a primeira troca, as repetidas saem; a que falta entra no topo, antes das regras. */
function comValor(g: Grupo, chave: "cor" | "produto", valor: string | null): Grupo {
  const limpo = valor === null ? "" : nomeLimpo(valor);
  const linhas: string[] = [];
  let posta = !limpo;
  for (const l of g.linhas) {
    if (partes(l)?.chave !== chave) linhas.push(l);
    else if (!posta) {
      linhas.push(valorDe(g, chave) === limpo ? l : `${chave}: ${limpo}`);
      posta = true;
    }
  }
  if (!posta) {
    const i = linhas.findIndex((l) => !DO_TOPO.includes(partes(l)?.chave ?? ""));
    linhas.splice(i < 0 ? linhas.length : i, 0, `${chave}: ${limpo}`);
  }
  return { ...g, linhas };
}

export const mudarCor = (l: ListaDeGrupos, nome: string, cor: string | null) => trocarGrupo(l, nome, (g) => comValor(g, "cor", cor));
export const mudarProduto = (l: ListaDeGrupos, nome: string, produto: string | null) => trocarGrupo(l, nome, (g) => comValor(g, "produto", produto));

export function criarGrupo(l: ListaDeGrupos, nome: string, cor: string | null = null): ListaDeGrupos {
  const limpo = nomeLimpo(nome);
  if (!limpo || grupoDe(l, limpo)) return l;
  return { ...l, grupos: [...l.grupos, { nome: limpo, linhas: cor ? [`cor: ${cor}`] : [] }] };
}

export function renomearGrupo(l: ListaDeGrupos, nome: string, novo: string): ListaDeGrupos {
  const limpo = nomeLimpo(novo);
  if (!limpo || grupoDe(l, limpo)) return l;
  return trocarGrupo(l, nome, (g) => ({ ...g, nome: limpo }));
}

/** A linha `regra` que segura as listas simples de um grupo que some. */
function linhaDaRegra(r: RegraDoGrupo): string {
  const campos = [r.titulo && `título \`${r.titulo}\``, r.repos && `repos \`${r.repos}\``, r.pastas && `pastas \`${r.pastas}\``];
  return `regra ${r.nome}: ${campos.filter(Boolean).join(" · ")}`;
}

/** `de` some; as regras, as correções e as linhas que o app não conhece vão para o fim de `em`. */
export function juntarGrupos(l: ListaDeGrupos, de: string, em: string): ListaDeGrupos {
  const sai = grupoDe(l, de);
  if (de === em || !sai || !grupoDe(l, em)) return l;
  const daLista = regraDasListas(sai);
  const vao = sai.linhas.filter((x) => !([...DO_TOPO, ...LISTAS] as string[]).includes(partes(x)?.chave ?? ""));
  const nova = trocarGrupo(l, em, (g) => {
    const comProduto = produtoDoGrupo(g) === null && produtoDoGrupo(sai) ? comValor(g, "produto", produtoDoGrupo(sai)) : g;
    return { ...comProduto, linhas: [...comProduto.linhas, ...(daLista ? [linhaDaRegra(daLista)] : []), ...vao] };
  });
  return { ...nova, grupos: nova.grupos.filter((g) => g.nome !== de) };
}

/**
 * O `## de` do ORDEM.txt depois de renomear ou juntar: troca só o título, ou leva as
 * linhas para o fim da seção que já existe. O resto do arquivo fica byte a byte.
 */
export function ordemComGrupo(texto: string, de: string, em: string): string {
  const linhas = texto.split(/(?<=\n)/);
  const inicio = linhas.findIndex((l) => tituloDaSecao(l) === de);
  if (inicio < 0) return texto;
  const fimDaSecao = (xs: string[], i: number) => {
    const j = xs.findIndex((l, n) => n > i && tituloDaSecao(l) !== null);
    return j < 0 ? xs.length : j;
  };
  if (!linhas.some((l) => tituloDaSecao(l) === em)) {
    linhas[inicio] = linhas[inicio].replace(/##\s+.*?(\s*)$/, (_, fim: string) => `## ${em}${fim}`);
    return linhas.join("");
  }
  const quebra = linhas[inicio].endsWith("\r\n") ? "\r\n" : "\n";
  const levadas = linhas.splice(inicio, fimDaSecao(linhas, inicio) - inicio).slice(1);
  while (levadas.length && !levadas.at(-1)!.trim()) levadas.pop();
  let onde = fimDaSecao(linhas, linhas.findIndex((l) => tituloDaSecao(l) === em));
  while (!linhas[onde - 1].trim()) onde--;
  if (levadas.length && !linhas[onde - 1].endsWith("\n")) linhas[onde - 1] += quebra;
  if (levadas.length && !levadas.at(-1)!.endsWith("\n") && onde < linhas.length) levadas[levadas.length - 1] += quebra;
  linhas.splice(onde, 0, ...levadas);
  return linhas.join("");
}

// O disco. A lista nasce só com o sim da pessoa: sem arquivo, mudar não faz nada.

/** O arquivo inteiro, ou por que não dá para mexer nele agora. */
export function conferirTexto(texto: string): string | null {
  if (!lerGrupos(texto).grupos.length) return "a lista de grupos está sem nenhum grupo, e outro programa pode estar gravando nela";
  // A mão troca por U+FFFD o que não é UTF-8: gravar de volta perderia a letra de verdade.
  if (texto.includes("\uFFFD")) return "a lista de grupos tem letra que não dá para ler (não está em UTF-8)";
  return null;
}

/** Uma gravação, com o que o arquivo tinha, para desfazer. */
export interface Gravacao {
  raiz: string;
  caminho: string;
  antes: string;
  depois: string;
}

/** Muda um arquivo que já existe, do texto de agora; null quando nada mudou. */
export async function mudarArquivo(arquivos: Arquivos, raiz: string, relativo: string, f: (texto: string) => string): Promise<Gravacao | null> {
  const caminho = `${raiz}/${relativo}`;
  let g: Gravacao | null = null;
  const mudou = await alterarDentro(arquivos, raiz, caminho, (antes) => {
    if (antes === null) return null;
    const depois = f(antes);
    if (depois === antes) return null;
    g = { raiz, caminho, antes, depois };
    return depois;
  });
  return mudou ? g : null;
}

/** Volta os arquivos ao que eram, só se todos ainda têm o que a mudança gravou: ou voltam todos, ou nenhum. */
export async function desfazerGravacoes(arquivos: Arquivos, gravacoes: Gravacao[]): Promise<boolean> {
  try {
    for (const g of gravacoes) if ((await arquivos.lerDentro(g.raiz, g.caminho)) !== g.depois) return false;
    for (const g of [...gravacoes].reverse()) if (!(await arquivos.trocarDentro(g.raiz, g.caminho, g.depois, g.antes))) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Lê, muda e grava a lista de grupos. `nomes`, de renomear ou juntar, leva junto o
 * ORDEM.txt de cada raiz: se um não grava, o que já foi volta, e nada muda.
 */
export async function mudarGrupos(
  arquivos: Arquivos,
  brain: string,
  f: (l: ListaDeGrupos) => ListaDeGrupos,
  nomes?: { de: string; em: string; raizes: string[] },
): Promise<Gravacao[]> {
  const lista = await mudarArquivo(arquivos, brain, ARQUIVO_DOS_GRUPOS, (texto) => {
    const recusa = conferirTexto(texto);
    if (recusa) throw new Error(recusa);
    const lida = lerGrupos(texto);
    const nova = f(lida);
    return nova === lida ? texto : textoDosGrupos(nova);
  });
  if (!lista) return [];
  const feitas = [lista];
  for (const raiz of nomes?.raizes ?? []) {
    const { de, em } = nomes!;
    try {
      if (!(await arquivos.existe(`${raiz}/${ARQUIVO_DA_ORDEM}`))) continue;
      const g = await mudarArquivo(arquivos, raiz, ARQUIVO_DA_ORDEM, (texto) => {
        const novo = ordemComGrupo(texto, de, em);
        if (novo !== texto && texto.includes("\uFFFD")) throw new Error("a ordem do Para continuar tem letra que não dá para ler (não está em UTF-8)");
        return novo;
      });
      if (g) feitas.push(g);
    } catch (e) {
      // Um atalho para fora não é ordem deste brain: quem manda nele é o outro.
      if (e instanceof ForaDaRaiz) continue;
      const voltou = await desfazerGravacoes(arquivos, feitas);
      throw voltou ? e : new Error(`${e instanceof Error ? e.message : String(e)}; e a lista de grupos já tinha mudado`);
    }
  }
  return feitas;
}

/** A proposta para quem ainda não tem a lista: os grupos do ORDEM.txt, ou nenhum. Nada grava aqui. */
export function proporGrupos(ordem: string | null, dono: string, hoje: string): ListaDeGrupos {
  const nomes = [...new Set((ordem ?? "").split("\n").map(tituloDaSecao))].filter((n): n is string => !!n && n !== SEM_GRUPO);
  return {
    cabecalho: [
      "# Grupos",
      "",
      `Dono: ${dono || "quem usa estas notas"}`,
      "",
      `A lista dos grupos de sessões do Tenancy, que as IAs das sessões também leem. Nasceu em ${hoje}, com o sim de quem usa.`,
      "",
      "Cada grupo: cor (novasce, food, legal, pessoal ou #RRGGBB), produto do Tenancy, palavras do título, repos e pastas.",
    ],
    grupos: nomes.map((nome) => ({ nome, linhas: [`cor: ${norm(nome).startsWith("pessoal") ? "pessoal" : "novasce"}`] })),
  };
}
