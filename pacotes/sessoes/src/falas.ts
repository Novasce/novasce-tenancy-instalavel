// A segunda vista da sessão: as falas inteiras, e as etapas de cada vez numa
// linha. Lê o que a CLI já desenhou no terminal, nunca o arquivo da conversa.
// Toda linha da tela cai num trecho, e só num: juntar os trechos devolve a tela.
import { ehPromptVazio, lerTela } from "./tela";
import { lerPedido } from "./pedido";

export type TipoDeTrecho =
  /** O que a pessoa pediu. */
  | "pessoa"
  /** O que a IA disse. */
  | "fala"
  /** O que ela fez entre uma fala e outra. */
  | "etapas"
  /** O pedido de permissão que está na tela: nunca se recolhe. */
  | "pedido"
  /** O que o app não sabe o que é: aparece como está. */
  | "tela"
  /** A caixa de escrever e o rodapé da CLI. */
  | "rodape";

export interface Trecho {
  tipo: TipoDeTrecho;
  linhas: string[];
  /** Nas etapas: a primeira linha de cada uma, sem o marcador. */
  etapas: string[];
}

const PESSOA = /^[>❯›] \S/;
/** A marca da vez dela: ⏺ no Mac e ● no Linux e no Windows (Claude), • no Codex. */
const DELA = /^[⏺●•] /;
/** O giro e o "trabalhou por" que ficam escritos: contam o andamento, não uma etapa. */
const ANDAMENTO = /^[✢✳✶✻✽·*] |^─ .+ ─+$/;
const BORDA = /^[─━]{3,}/;
const RESULTADO = /^\s+⎿/;
const RESULTADO_DO_CODEX = /^\s+└ /;
const FERRAMENTA = /^[A-Z]\w*\(/;
const VERBO_DO_CODEX = /^(Ran|Explored|Edited|Added|Deleted|Called|Searched|Viewed|Updated)\b/;

const limpa = (l: string) => l.replace(/[\u0000\u00a0]/g, " ").trimEnd();
const recuada = (l: string) => l === "" || l.startsWith(" ");

export function separarFalas(linhasDaTela: string[]): Trecho[] {
  const linhas = linhasDaTela.map(limpa);
  const fim = comecoDoFim(linhas);
  const trechos: Trecho[] = [];
  for (let i = 0; i < fim.de; ) {
    let ate = i + 1;
    while (ate < fim.de && recuada(linhas[ate])) ate++;
    por(trechos, classificar(linhas.slice(i, ate)));
    i = ate;
  }
  if (fim.de < linhas.length) trechos.push({ tipo: fim.tipo, linhas: linhas.slice(fim.de), etapas: [] });
  return trechos;
}

/** Etapas seguidas viram uma linha só, e o que o app não conhece fica junto. */
function por(trechos: Trecho[], t: Trecho): void {
  const antes = trechos[trechos.length - 1];
  if (antes && antes.tipo === t.tipo && (t.tipo === "etapas" || t.tipo === "tela")) {
    antes.linhas.push(...t.linhas);
    antes.etapas.push(...t.etapas);
  } else trechos.push(t);
}

function classificar(linhas: string[]): Trecho {
  const [primeira] = linhas;
  if (PESSOA.test(primeira)) return { tipo: "pessoa", linhas, etapas: [] };
  if (ANDAMENTO.test(primeira)) return { tipo: "etapas", linhas, etapas: [] };
  if (!DELA.test(primeira)) return { tipo: "tela", linhas, etapas: [] };
  return ehEtapa(linhas) ? { tipo: "etapas", linhas, etapas: [primeira.slice(2).trim()] } : { tipo: "fala", linhas, etapas: [] };
}

/**
 * Na dúvida é fala: uma etapa à vista só ocupa espaço, e uma fala recolhida some
 * de quem está lendo.
 */
function ehEtapa(linhas: string[]): boolean {
  const titulo = linhas[0].slice(2).trim();
  // O título pode ocupar mais de uma linha; o resultado vem colado nele, antes de qualquer linha vazia.
  const vazia = linhas.indexOf("");
  const colado = linhas.slice(1, vazia < 0 ? undefined : vazia);
  if (linhas[0].startsWith("•")) {
    return /^Running /.test(titulo) || (VERBO_DO_CODEX.test(titulo) && (colado.some((l) => RESULTADO_DO_CODEX.test(l)) || /\(\+\d+ -\d+\)$/.test(titulo)));
  }
  return FERRAMENTA.test(titulo) || colado.some((l) => RESULTADO.test(l)) || /\(ctrl\+o to expand\)$/.test([titulo, ...colado].join(" ").trim());
}

/** Onde começa o que não é conversa: o pedido de permissão, ou a caixa e o rodapé da CLI. */
function comecoDoFim(linhas: string[]): { de: number; tipo: "pedido" | "rodape" } {
  let cheia = linhas.length;
  while (cheia > 0 && linhas[cheia - 1] === "") cheia--;
  const nada = { de: linhas.length, tipo: "rodape" as const };
  if (!cheia) return nada;
  const caixa = caixaDaCli(linhas, cheia);
  if (caixa !== null) return { de: caixa, tipo: "rodape" };
  const pedido = pedidoNaTela(linhas, cheia);
  if (pedido !== null) return { de: pedido, tipo: "pedido" };
  // O Codex: um › livre, sozinho entre linhas vazias, com o rodapé embaixo.
  if (lerTela(linhas.slice(0, cheia).join("\n")).promptLivre) {
    for (let i = cheia - 1; i >= Math.max(0, cheia - 8); i--) if (/^[›❯>]/.test(linhas[i]) && (ehPromptVazio(linhas[i]) || linhas[i].startsWith("› Ask "))) return { de: i, tipo: "rodape" };
  }
  return nada;
}

/** A borda de cima da caixa do Claude, também com um texto ainda não enviado nela. */
function caixaDaCli(linhas: string[], cheia: number): number | null {
  const base = ultimaAntes(linhas, cheia, Math.max(0, cheia - 14), (l) => BORDA.test(l));
  if (base === null) return null;
  const topo = ultimaAntes(linhas, base, 0, (l) => BORDA.test(l) || !(recuada(l) || /^[❯>]/.test(l)));
  return topo !== null && BORDA.test(linhas[topo]) && /^[❯>](\s|$)/.test(linhas[topo + 1]) ? topo : null;
}

function pedidoNaTela(linhas: string[], cheia: number): number | null {
  const texto = linhas.slice(Math.max(0, cheia - 60), cheia).join("\n");
  if (!lerTela(texto).pedePermissao || !lerPedido(texto)) return null;
  const pergunta = ultimaAntes(linhas, cheia, 0, (l) => /^[│┃\s]*(do you want to|would you like to) /i.test(l));
  if (pergunta === null) return null;
  // O pedido começa na moldura dele; sem moldura, na própria pergunta.
  if (/^\s*would/i.test(linhas[pergunta])) return pergunta;
  return ultimaAntes(linhas, pergunta, Math.max(0, pergunta - 60), (l) => l.startsWith("╭") || BORDA.test(l)) ?? pergunta;
}

function ultimaAntes(linhas: string[], de: number, ate: number, vale: (l: string) => boolean): number | null {
  for (let i = de - 1; i >= ate; i--) if (vale(linhas[i])) return i;
  return null;
}

/** Quantos arquivos as etapas mudaram: o mesmo arquivo conta uma vez. */
export function arquivosMudados(etapas: string[]): number {
  const nomes = new Set<string>();
  let semNome = 0;
  for (const e of etapas) {
    const claude = /^(?:Update|Edit|MultiEdit|Write|Create|NotebookEdit)\((.+?)\)?$/.exec(e);
    const varios = /^Edited (\d+) files?\b/.exec(e);
    const codex = /^(?:Edited|Added|Deleted) (.+?)(?: \(\+\d+ -\d+\))?$/.exec(e);
    if (claude) nomes.add(claude[1]);
    else if (varios) semNome += Number(varios[1]);
    else if (codex) nomes.add(codex[1]);
  }
  return nomes.size + semNome;
}

/** A linha que fica no lugar das etapas. Trabalhando, ela diz o que está acontecendo agora. */
export function linhaDasEtapas(t: Trecho, trabalhando: boolean): string {
  const ultima = t.etapas[t.etapas.length - 1];
  const andamento = (t.linhas.find((l) => ANDAMENTO.test(l)) ?? t.linhas[0]).replace(/^[✢✳✶✻✽·*─] ?/, "").replace(/ ─+$/, "").trim();
  if (trabalhando) return `Agora: ${ultima ?? andamento}`;
  if (!t.etapas.length) return andamento;
  const n = t.etapas.length;
  const mudou = arquivosMudados(t.etapas);
  return `${n === 1 ? "1 etapa" : `${n} etapas`}${mudou ? ` e ${mudou === 1 ? "1 arquivo mudado" : `${mudou} arquivos mudados`}` : ""}`;
}

export interface Paragrafo {
  texto: string;
  /** Tabela ou árvore feita de traços: só se entende com letra de largura fixa. */
  desenho: boolean;
}

const ITEM = /^([-*•+]|\d+[.)])\s/;

/**
 * O texto de uma fala sem o marcador nem o recuo, e com as linhas que a CLI
 * quebrou por falta de largura juntas de novo: a quebra é dela só quando a
 * primeira palavra da linha de baixo não cabia na de cima.
 */
export function paragrafos(linhas: string[], colunas: number): Paragrafo[] {
  const lista: Paragrafo[] = [];
  let acima: string | null = null;
  linhas.forEach((bruta, i) => {
    const linha = i === 0 ? bruta.replace(/^[⏺●•>❯›] /, "") : bruta.replace(/^ {1,2}/, "");
    if (linha.trim() === "") return void (acima = null);
    const desenho = /[│┃┌└├╭╰┼═]/.test(linha);
    const palavra = linha.trim().split(" ")[0];
    const cabia = acima !== null && [...acima].length + 1 + [...palavra].length <= colunas - 4;
    const anterior = lista[lista.length - 1];
    if (acima !== null && !cabia && !desenho && !anterior.desenho && !ITEM.test(linha.trim())) anterior.texto += ` ${linha.trim()}`;
    else lista.push({ texto: linha, desenho });
    acima = bruta;
  });
  return lista;
}

/** A última coisa que ela disse, em texto corrido; null quando ainda não disse nada. */
export function ultimaFala(trechos: Trecho[], colunas: number): string | null {
  const t = trechos.filter((x) => x.tipo === "fala").at(-1);
  return t ? paragrafos(t.linhas, colunas).map((p) => p.texto).join("\n") : null;
}
