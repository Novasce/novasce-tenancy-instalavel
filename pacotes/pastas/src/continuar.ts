import { ForaDaRaiz, type Arquivos } from "./arquivos";
import { dobrar, juntar, lerLeia, secao, type Leia } from "./leia";
import { desfazerGravacoes, mudarArquivo, type Gravacao } from "./grupos";
import { compararNomes, moverSemSobrescrever, desfazerMover, nomeDe, pastasEm } from "./nome";
import { ARQUIVO_DA_RESPOSTA, juntarResposta } from "./resposta";

export type EstadoDaPasta = "a-continuar" | "continuados" | "em-espera";

export interface PastaParaContinuar {
  brain: string;
  estado: EstadoDaPasta;
  nome: string;
  caminho: string;
  /** Só a pasta de a-continuar abre sessão. */
  podeAbrir: boolean;
  /** Lido do LEIA nas pastas em espera, que aparecem com ele. */
  ondeParou?: string[];
}

/** Quantas pastas de continuados cada brain mostra: as mais novas pelo nome. */
export const HISTORICO = 60;

/** Caminho absoluto, sem "~", sem barra no fim e com os atalhos resolvidos. */
export async function normalizarPasta(arquivos: Arquivos, caminho: string, home: string): Promise<string> {
  let p = caminho === "~" ? home : caminho.startsWith("~/") ? home + caminho.slice(1) : caminho;
  p = await arquivos.caminhoReal(p);
  while (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  return p;
}

/** O texto, ou null quando falta ou quando um atalho leva para fora de `raiz`. */
export async function textoOuNada(arquivos: Arquivos, raiz: string, caminho: string): Promise<string | null> {
  try {
    return await arquivos.lerDentro(raiz, caminho);
  } catch (e) {
    if (e instanceof ForaDaRaiz) return null;
    throw e;
  }
}

/** O LEIA de uma pasta; o que falta ou aponta para fora do brain conta como vazio. */
export async function lerLeiaDaPasta(arquivos: Arquivos, brain: string, pasta: string): Promise<Leia> {
  return lerLeia((await textoOuNada(arquivos, brain, `${pasta}/LEIA.txt`)) ?? "");
}

export async function listarParaContinuar(arquivos: Arquivos, brains: string[], home: string) {
  const unicos: string[] = [];
  for (const b of brains) {
    const n = await normalizarPasta(arquivos, b, home);
    if (!unicos.includes(n)) unicos.push(n);
  }
  const item = (brain: string, estado: EstadoDaPasta, nome: string): PastaParaContinuar => ({
    brain,
    estado,
    nome,
    caminho: `${brain}/continuar/${estado}/${nome}`,
    podeAbrir: estado === "a-continuar",
  });
  const aContinuar: PastaParaContinuar[] = [];
  const continuados: PastaParaContinuar[] = [];
  const emEspera: PastaParaContinuar[] = [];
  for (const brain of unicos) {
    for (const nome of await pastasEm(arquivos, `${brain}/continuar/a-continuar`)) aContinuar.push(item(brain, "a-continuar", nome));
    for (const nome of (await pastasEm(arquivos, `${brain}/continuar/continuados`)).slice(-HISTORICO))
      continuados.push(item(brain, "continuados", nome));
    for (const nome of await pastasEm(arquivos, `${brain}/continuar/em-espera`)) {
      const p = item(brain, "em-espera", nome);
      p.ondeParou = ondeParou(await lerLeiaDaPasta(arquivos, brain, p.caminho));
      emEspera.push(p);
    }
  }
  continuados.sort((a, b) => compararNomes(b.nome, a.nome));
  return { brains: unicos, aContinuar, continuados, emEspera };
}

/** Onde parou: ONDE PAROU, ou ASSUNTO, ou o texto antes do primeiro título, ou a primeira seção que não é espera. */
export function ondeParou(leia: Leia): string[] {
  const s = secao(leia, ["ONDE PAROU", "ONDE PARAMOS"]) ?? secao(leia, ["ASSUNTO"]);
  if (s) return s.linhas;
  if (leia.preambulo.length) return leia.preambulo;
  return leia.secoes.find((x) => !x.titulo.includes("ESPERA"))?.linhas ?? [];
}

export function oQueEspera(leia: Leia): string[] {
  return juntar(leia, "ESPERA");
}

/** O que falta para a pasta em espera andar: a seção dela, ou a linha solta que começa com "EM ESPERA". */
export function motivoDaEspera(leia: Leia): string[] {
  const s = secao(leia, ["EM ESPERA ATÉ", "EM ESPERA"]) ?? leia.secoes.find((x) => x.titulo === "ESPERA");
  if (s?.linhas.length) return s.linhas;
  const solta = [...leia.preambulo, ...leia.secoes.flatMap((x) => x.linhas)].find((l) => /^(EM ESPERA|ESPERA )/.test(l.toUpperCase()));
  if (!solta?.startsWith("EM ESPERA")) return solta ? [solta] : [];
  const resto = solta.slice("EM ESPERA".length).replace(/^[ .,:\-—–]+/, "");
  return resto ? [resto] : [];
}

/** A seção SOZINHA do LEIA: o porquê de abrir sem outra sessão rodando, ou null. */
export function sozinha(leia: Leia): string | null {
  const s = leia.secoes.find((x) => x.titulo === "SOZINHA");
  return s ? s.linhas.join(" ") || "sem outra sessão rodando" : null;
}

export interface Destravada {
  de: string;
  para: string;
  /** A troca na primeira linha do pedido; null quando ela não apontava para em-espera. */
  gravacao: Gravacao | null;
}

/** Destravou: a pasta vai para a-continuar, e a primeira linha do pedido passa a apontar para lá. */
export async function destravar(arquivos: Arquivos, brain: string, pasta: string): Promise<Destravada> {
  const para = await moverSemSobrescrever(arquivos, brain, pasta, `${brain}/continuar/a-continuar`);
  const antes = `continuar/em-espera/${nomeDe(pasta).normalize("NFC")}/`;
  const gravacao = await mudarArquivo(arquivos, brain, `${para.slice(brain.length + 1)}/prompt.txt`, (texto) => {
    const fim = /\r?\n|$/.exec(texto)!.index;
    const primeira = texto.slice(0, fim).normalize("NFC");
    if (!primeira.includes(antes) || texto.includes("\uFFFD")) return texto;
    return primeira.split(antes).join(`continuar/a-continuar/${nomeDe(para)}/`) + texto.slice(fim);
  });
  return { de: pasta, para, gravacao };
}

/** O desfazer do Destravou. False: a pasta voltou, mas o pedido foi mexido depois e ficou como está. */
export async function voltarParaAEspera(arquivos: Arquivos, brain: string, d: Destravada): Promise<boolean> {
  await desfazerMover(arquivos, brain, d.para, d.de);
  return !d.gravacao || desfazerGravacoes(arquivos, [{ ...d.gravacao, caminho: `${d.de}/prompt.txt` }]);
}

// Modelo e esforço para abrir.

export type Motor = "claude" | "codex" | "agy";
export type Esforco = "baixo" | "médio" | "alto" | "altíssimo" | "máximo";

export interface ModeloParaAbrir {
  modelo: string | null;
  rotulo: string;
  esforco: Esforco | null;
}

const NIVEIS: Record<string, Esforco> = {
  baixo: "baixo", low: "baixo", medio: "médio", medium: "médio", alto: "alto", high: "alto",
  altissimo: "altíssimo", xhigh: "altíssimo", maximo: "máximo", max: "máximo",
};

const NA_CLI: Record<Esforco, string> = { baixo: "low", médio: "medium", alto: "high", altíssimo: "xhigh", máximo: "max" };

function lerEsforco(texto: string): Esforco | null {
  const palavras = dobrar(texto).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  for (let i = 0; i < palavras.length - 1; i++) {
    if (["esforco", "raciocinio", "effort", "reasoning"].includes(palavras[i]) && NIVEIS[palavras[i + 1]]) {
      return NIVEIS[palavras[i + 1]];
    }
  }
  return null;
}

function versao(p: string): string | null {
  const v = p.replace(/,/g, ".").replace(/^\.+|\.+$/g, "");
  return /^\d(?:[\d.]*\d)?$/.test(v) ? v : null;
}

function lerModelo(texto: string, motor: Motor): { modelo: string | null; rotulo: string } {
  const palavras = dobrar(texto).split(/[ ,;()]+/).filter(Boolean);
  if (motor === "claude") {
    for (let i = 0; i < palavras.length; i++) {
      const p = palavras[i];
      if (!["opus", "sonnet", "haiku", "fable"].includes(p)) continue;
      const nome = p[0].toUpperCase() + p.slice(1);
      const v = i + 1 < palavras.length ? versao(palavras[i + 1]) : null;
      return v ? { modelo: `claude-${p}-${v.replace(/\./g, "-")}`, rotulo: `${nome} ${v}` } : { modelo: p, rotulo: nome };
    }
    return { modelo: null, rotulo: "padrão do Claude Code" };
  }
  const id = palavras.find((p) => p.startsWith("gpt-") || p.startsWith("gemini-") || p.startsWith("claude-"));
  if (id) return { modelo: id, rotulo: id };
  return { modelo: null, rotulo: `padrão do ${motor === "codex" ? "Codex" : "agy"}` };
}

/** A seção MODELO E ESFORÇO do LEIA, para uma CLI. A linha dos subagentes e o porquê não contam. */
export function modeloDoLeia(leia: Leia, motor: Motor): ModeloParaAbrir | null {
  const s = secao(leia, ["MODELO E ESFORÇO", "MODELO E ESFORCO"]);
  if (!s) return null;
  for (const linha of s.linhas) {
    const dois = linha.indexOf(":");
    if (dois < 0) continue;
    const quem = dobrar(linha.slice(0, dois));
    if (quem.includes("subagente")) continue;
    if (!quem.includes(motor) && !(motor === "agy" && quem.includes("antigravity"))) continue;
    let valor = linha.slice(dois + 1);
    const ponto = valor.indexOf(". ");
    if (ponto >= 0) valor = valor.slice(0, ponto);
    return { ...lerModelo(valor, motor), esforco: lerEsforco(valor) };
  }
  return null;
}

export interface Aceita {
  modelo: boolean;
  esforco: boolean;
}

/** As opções da linha de comando; a que a CLI não aceita fica de fora e vale o padrão dela. */
export function opcoesDaCli(
  motor: Motor,
  escolha: { modelo: string | null; esforco: Esforco | null },
  aceita: Aceita,
): string[] {
  const opcoes: string[] = [];
  if (escolha.modelo && aceita.modelo) opcoes.push(motor === "codex" ? "-m" : "--model", escolha.modelo);
  if (escolha.esforco && aceita.esforco) {
    const valor = NA_CLI[escolha.esforco];
    if (motor === "codex") opcoes.push("-c", `model_reasoning_effort="${valor}"`);
    else opcoes.push("--effort", valor);
  }
  return opcoes;
}

/** Quanto a conferência do --help espera antes de abrir no padrão. */
export const PRAZO_DA_AJUDA_MS = 5000;

export type RespostaDaAjuda = { codigo: number; saida: string } | { esgotou: true };
export type Aviso = "ajuda-sem-resposta" | "nao-aceita-modelo" | "nao-aceita-esforco" | "nao-aceita-modelo-nem-esforco";

/** Roda `<cli> --help` com prazo e diz o que a CLI aceita. */
export async function conferirAjuda(
  motor: Motor,
  executavel: string,
  rodar: (comando: string[], prazoMs: number) => Promise<RespostaDaAjuda>,
): Promise<Aceita & { semResposta: boolean }> {
  const r = await rodar([executavel, "--help"], PRAZO_DA_AJUDA_MS);
  if ("esgotou" in r) return { modelo: false, esforco: false, semResposta: true };
  const ok = r.codigo === 0;
  return {
    modelo: ok && r.saida.includes("--model"),
    esforco: ok && r.saida.includes(motor === "codex" ? "--config" : "--effort"),
    semResposta: false,
  };
}

/** O aviso ao abrir, só pelo que o LEIA pediu e a CLI não aceitou. */
export function avisoDaAbertura(
  escolha: { modelo: string | null; esforco: Esforco | null },
  aceita: Aceita & { semResposta?: boolean },
): Aviso | null {
  const semModelo = !!escolha.modelo && !aceita.modelo;
  const semEsforco = !!escolha.esforco && !aceita.esforco;
  if (!semModelo && !semEsforco) return null;
  if (aceita.semResposta) return "ajuda-sem-resposta";
  return semModelo && semEsforco ? "nao-aceita-modelo-nem-esforco" : semModelo ? "nao-aceita-modelo" : "nao-aceita-esforco";
}

/** O texto do aviso, com o nome da CLI. */
export function textoDoAviso(aviso: Aviso, cli: string): string {
  if (aviso === "ajuda-sem-resposta") return `O ${cli} não respondeu ao --help em 5 s: ficou o padrão dele.`;
  const oque = { "nao-aceita-modelo": "o modelo", "nao-aceita-esforco": "o esforço", "nao-aceita-modelo-nem-esforco": "o modelo nem o esforço" }[aviso];
  return `O ${cli} deste computador não aceita ${oque} pela linha de comando: ficou o padrão dele.`;
}

// Abrir sessão com a pasta.

export const LIMITE_DO_PROMPT = 256 * 1024;

function bytesUtf8(texto: string): number {
  let n = 0;
  for (const c of texto) {
    const p = c.codePointAt(0)!;
    n += p < 0x80 ? 1 : p < 0x800 ? 2 : p < 0x10000 ? 3 : 4;
  }
  return n;
}

export type MotivoDeNaoAbrir = "sem-prompt" | "prompt-fora" | "prompt-grande" | "cli-ausente" | "mudou" | "nao-moveu" | "sessao-falhou";

export interface ResultadoDeAbrir {
  abriu: boolean;
  motivo?: MotivoDeNaoAbrir;
  /** Onde a pasta ficou. */
  pasta: string;
  /** A ficha da CLI em Ferramentas abriu. */
  ficha?: boolean;
}

/**
 * Abre a sessão com o prompt da pasta. A pasta vai para continuados antes da CLI, a sessão recebe a
 * linha "já moveu" e, se a sessão não abrir, a pasta volta ao caminho exato.
 */
export async function abrirPasta(
  arquivos: Arquivos,
  p: {
    brain: string;
    pasta: string;
    app: string;
    cliExiste: () => Promise<boolean>;
    /** Confere o texto que vai ser entregue, o mesmo que foi lido aqui. Falso: nada se move nem abre. */
    confere?: (prompt: string) => Promise<boolean>;
    iniciar: (prompt: string) => Promise<boolean>;
  },
): Promise<ResultadoDeAbrir> {
  let prompt: string;
  try {
    prompt = (await arquivos.lerDentro(p.brain, `${p.pasta}/prompt.txt`)) ?? "";
  } catch (e) {
    if (e instanceof ForaDaRaiz) return { abriu: false, motivo: "prompt-fora", pasta: p.pasta };
    throw e;
  }
  if (!prompt) return { abriu: false, motivo: "sem-prompt", pasta: p.pasta };
  prompt = juntarResposta(prompt, await textoOuNada(arquivos, p.brain, `${p.pasta}/${ARQUIVO_DA_RESPOSTA}`));
  if (bytesUtf8(prompt) > LIMITE_DO_PROMPT) return { abriu: false, motivo: "prompt-grande", pasta: p.pasta };
  if (!(await p.cliExiste().catch(() => false))) return { abriu: false, motivo: "cli-ausente", pasta: p.pasta, ficha: true };
  if (p.confere && !(await p.confere(prompt).catch(() => false))) return { abriu: false, motivo: "mudou", pasta: p.pasta };
  let destino: string;
  try {
    destino = await moverSemSobrescrever(arquivos, p.brain, p.pasta, `${p.brain}/continuar/continuados`);
  } catch {
    return { abriu: false, motivo: "nao-moveu", pasta: p.pasta };
  }
  const relativo = destino.slice(p.brain.length + 1);
  const texto = `(O ${p.app} já moveu esta pasta para ${relativo}/: o primeiro passo está feito.)\n\n${prompt}`;
  if (await p.iniciar(texto).catch(() => false)) return { abriu: true, pasta: destino };
  try {
    await desfazerMover(arquivos, p.brain, destino, p.pasta);
    return { abriu: false, motivo: "sessao-falhou", pasta: p.pasta };
  } catch {
    return { abriu: false, motivo: "sessao-falhou", pasta: destino };
  }
}

/** Copiar o prompt, com a resposta colada embaixo, não move a pasta. */
export async function copiarPrompt(arquivos: Arquivos, brain: string, pasta: string): Promise<string> {
  const prompt = (await arquivos.lerDentro(brain, `${pasta}/prompt.txt`)) ?? "";
  return juntarResposta(prompt, await textoOuNada(arquivos, brain, `${pasta}/${ARQUIVO_DA_RESPOSTA}`));
}
