// A estrutura das notas, no formato do caso CP-EST: só números e nomes de pasta,
// nenhum nome de arquivo, nenhum texto. Ainda não é o corpo que a API recebe: a
// conversão para a rota das boas-vindas entra com o envio, na próxima etapa.
import { partirWiki } from "@novasce/vault";
import { lerCabecalho, porPontosDeCodigo, semCRLF } from "./texto";

export interface ArquivoDaPasta {
  /** Relativo à pasta, com `/` (a casca do Windows troca a `\`). */
  caminho: string;
  /** O texto; null quando não é texto (uma imagem). */
  texto: string | null;
  /** A hora em que mudou pela última vez, ISO 8601 com fuso. */
  modificado: string;
}

export interface Estrutura {
  notas: number;
  pastas: number;
  pastasMaisCheias: { pasta: string; notas: number }[];
  notasPorMes: { mes: string; notas: number }[];
  links: number;
  diario: boolean;
  canvas: number;
}

export const MAIS_CHEIAS = 20;

/** Fica de fora o caminho com parte que começa com ponto ou igual a `node_modules`. */
export function entraNaEstrutura(caminho: string): boolean {
  return caminho.split("/").every((parte) => parte !== "" && !parte.startsWith(".") && parte !== "node_modules");
}

const ehNota = (caminho: string) => /\.md$/i.test(caminho);
const semMd = (caminho: string) => caminho.replace(/\.md$/i, "");
const pastaDe = (caminho: string) => (caminho.includes("/") ? caminho.slice(0, caminho.lastIndexOf("/")) : "");
const nomeDe = (caminho: string) => caminho.slice(caminho.lastIndexOf("/") + 1);

/** O mês (`AAAA-MM`) de uma hora, no fuso dado. */
export function mesNoFuso(hora: string, fuso: string): string {
  const d = new Date(hora);
  if (Number.isNaN(d.getTime())) throw new Error(`hora fora do ISO-8601: ${hora}`);
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit" }).formatToParts(d);
  const ano = partes.find((p) => p.type === "year")!.value;
  const mes = partes.find((p) => p.type === "month")!.value;
  return `${ano}-${mes}`;
}

/** Os 12 meses que terminam no mês dado, do mais antigo ao mais novo. */
export function dozeMeses(ultimo: string): string[] {
  const [a, m] = ultimo.split("-").map(Number);
  const meses: string[] = [];
  for (let i = 11; i >= 0; i--) {
    const total = a * 12 + (m - 1) - i;
    meses.push(`${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`);
  }
  return meses;
}

/** O texto onde os links valem: sem o cabeçalho, sem os blocos de três crases, sem o código em linha. */
export function textoDosLinks(texto: string): string {
  const limpo = semCRLF(texto);
  const cab = lerCabecalho(limpo);
  const corpo = cab ? cab.resto : limpo;
  const fora: string[] = [];
  let noBloco = false;
  for (const linha of corpo.split("\n")) {
    if (linha.trimStart().startsWith("```")) {
      noBloco = !noBloco;
      continue;
    }
    if (!noBloco) fora.push(linha.replace(/`[^`\n]*`/g, ""));
  }
  return fora.join("\n");
}

export interface AlvoDeLink {
  alvo: string;
  /** O link de Markdown é lido a partir da raiz. */
  markdown: boolean;
}

/** Os alvos dos links do Obsidian e dos de Markdown para `.md`, sem seção nem apelido. */
export function alvosDosLinks(texto: string): AlvoDeLink[] {
  const corpo = textoDosLinks(texto);
  const alvos: AlvoDeLink[] = [];
  for (const m of corpo.matchAll(/!?\[\[([^\]\n]+)\]\]/g)) {
    const alvo = partirWiki(m[1])[0];
    alvos.push({ alvo: semMd(alvo.trim()).trim(), markdown: false });
  }
  for (const m of corpo.matchAll(/\[[^\]\n]*\]\(([^)\n]+)\)/g)) {
    const bruto = m[1].trim().split("#")[0];
    if (bruto.includes("://") || !/\.md$/i.test(bruto)) continue;
    let alvo = bruto;
    try {
      alvo = decodeURIComponent(bruto);
    } catch {
      alvo = bruto.replace(/%20/g, " ");
    }
    alvos.push({ alvo: semMd(alvo.trim()).trim(), markdown: true });
  }
  return alvos;
}

/** Os apelidos da propriedade `aliases` (em lista `[a, b]`, em linhas `- a` ou um só). */
export function apelidos(texto: string): string[] {
  const cab = lerCabecalho(semCRLF(texto));
  if (!cab) return [];
  const tira = (v: string) => v.trim().replace(/^["']|["']$/g, "").trim();
  const lidos: string[] = [];
  for (let i = 0; i < cab.linhas.length; i++) {
    const m = /^aliases\s*:(.*)$/.exec(cab.linhas[i]);
    if (!m) continue;
    const valor = m[1].trim();
    if (valor.startsWith("[")) {
      lidos.push(...valor.replace(/^\[|\]$/g, "").split(",").map(tira));
    } else if (valor) {
      lidos.push(tira(valor));
    } else {
      for (let j = i + 1; j < cab.linhas.length && /^\s*-\s/.test(cab.linhas[j]); j++) {
        lidos.push(tira(cab.linhas[j].replace(/^\s*-\s/, "")));
      }
    }
  }
  return lidos.filter(Boolean);
}

const menosPastasEMenorCaminho = (a: string, b: string) =>
  a.split("/").length - b.split("/").length || porPontosDeCodigo(a, b);

/** Acha a nota do alvo, sem diferença de maiúscula: caminho inteiro, nome, apelido. */
export function acharNota(alvo: AlvoDeLink, notas: string[], apelidosPorNota: Map<string, string[]>): string | null {
  const a = alvo.alvo.normalize("NFC").toLowerCase();
  if (!a) return null;
  if (alvo.markdown && a.split("/").some((p) => p === ".." || p === ".")) return null;
  // `notas` chega na ordem dos pontos de código; no Linux, `Plano.md` e `plano.md` podem
  // coexistir: vence a de caixa igual ao alvo, senão a primeira nessa ordem.
  const exato = alvo.alvo.normalize("NFC");
  const inteiros = notas.filter((n) => semMd(n).toLowerCase() === a);
  const inteiro = inteiros.find((n) => semMd(n) === exato) ?? inteiros[0];
  if (inteiro) return inteiro;
  const ultima = a.slice(a.lastIndexOf("/") + 1);
  const pelaPonta = notas
    .filter((n) => semMd(nomeDe(n)).toLowerCase() === ultima)
    .filter((n) => !a.includes("/") || semMd(n).toLowerCase().endsWith("/" + a))
    .sort(menosPastasEMenorCaminho);
  if (pelaPonta.length) return pelaPonta[0];
  const peloApelido = notas
    .filter((n) => (apelidosPorNota.get(n) ?? []).some((ap) => ap.normalize("NFC").toLowerCase() === a))
    .sort(porPontosDeCodigo);
  return peloApelido[0] ?? null;
}

/** Os caminhos sem depender da ordem em que o disco os deu. */
const emOrdem = (caminhos: string[]) => [...caminhos].sort(porPontosDeCodigo);

/** Conta a estrutura no relógio e no fuso dados. */
export function contarEstrutura(arquivos: ArquivoDaPasta[], relogio: string, fuso: string): Estrutura {
  const entram = arquivos
    .map((a) => ({ ...a, caminho: a.caminho.normalize("NFC") }))
    .filter((a) => entraNaEstrutura(a.caminho));
  const notas = entram.filter((a) => ehNota(a.caminho));
  const caminhos = emOrdem(notas.map((n) => n.caminho));

  const pastas = new Set<string>();
  for (const a of entram) {
    const partes = a.caminho.split("/");
    for (let i = 1; i < partes.length; i++) pastas.add(partes.slice(0, i).join("/"));
  }

  const porPasta = new Map<string, number>();
  for (const n of caminhos) {
    const p = pastaDe(n);
    if (p) porPasta.set(p, (porPasta.get(p) ?? 0) + 1);
  }
  const pastasMaisCheias = [...porPasta]
    .map(([pasta, n]) => ({ pasta, notas: n }))
    .sort((a, b) => b.notas - a.notas || porPontosDeCodigo(a.pasta, b.pasta))
    .slice(0, MAIS_CHEIAS);

  const meses = dozeMeses(mesNoFuso(relogio, fuso));
  const contagem = new Map(meses.map((m) => [m, 0]));
  for (const n of notas) {
    const m = mesNoFuso(n.modificado, fuso);
    if (contagem.has(m)) contagem.set(m, contagem.get(m)! + 1);
  }

  const apelidosPorNota = new Map(notas.map((n) => [n.caminho, n.texto ? apelidos(n.texto) : []]));
  const pares = new Set<string>();
  for (const n of notas) {
    if (!n.texto) continue;
    for (const alvo of alvosDosLinks(n.texto)) {
      const destino = acharNota(alvo, caminhos, apelidosPorNota);
      if (destino && destino !== n.caminho) pares.add(`${n.caminho}\u0000${destino}`);
    }
  }

  return {
    notas: notas.length,
    pastas: pastas.size,
    pastasMaisCheias,
    notasPorMes: meses.map((mes) => ({ mes, notas: contagem.get(mes)! })),
    links: pares.size,
    diario: caminhos.some((n) => /^\d{4}-\d{2}-\d{2}$/.test(semMd(nomeDe(n)))),
    canvas: entram.filter((a) => /\.canvas$/i.test(a.caminho)).length,
  };
}
