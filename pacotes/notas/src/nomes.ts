import { mesmaForma, nomeLimpo } from "@novasce/vault";
import type { Sistema } from "./erros";

export const nomeDaNota = (caminho: string): string => caminho.slice(caminho.lastIndexOf("/") + 1).replace(/\.md$/i, "");
export const pastaDaNota = (caminho: string): string => caminho.slice(0, Math.max(0, caminho.lastIndexOf("/")));
export const juntar = (pasta: string, nome: string): string => (pasta === "" ? nome : `${pasta}/${nome}`);

/** Sem acento e em minúscula, para procurar. */
export const dobrar = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Dois caminhos que ocupam o mesmo lugar: a forma do acento não conta; a caixa, só onde o disco a vê. */
export const mesmoLugar = (caminho: string, sistema: Sistema): string => (sistema === "windows" ? mesmaForma(caminho) : caminho.normalize("NFC"));

const RESERVADOS = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)/i;

/** O nome que o disco e o link aceitam, ou a recusa. O Windows aceita menos. */
export function nomeQueVale(nome: string, sistema: Sistema): { nome: string } | { recusa: string } {
  let limpo = nomeLimpo(nome.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, " "));
  if (sistema === "windows") limpo = nomeLimpo(limpo.replace(/[<>"?*]/g, " ").replace(/[. ]+$/, ""));
  if (limpo.startsWith(".")) return { recusa: "O nome não pode começar com ponto: a nota sumiria das listas." };
  if (sistema === "windows" && RESERVADOS.test(limpo)) return { recusa: `O Windows não aceita uma nota chamada ${limpo}.` };
  return { nome: limpo };
}

/** Uma pasta digitada: relativa, sem subir e sem parte oculta. Vazia é a raiz. */
export function pastaQueVale(pasta: string, sistema: Sistema): { pasta: string } | { recusa: string } {
  const partes: string[] = [];
  for (const p of pasta.split("/").map((x) => x.trim()).filter(Boolean)) {
    const v = nomeQueVale(p, sistema);
    if ("recusa" in v) return { recusa: v.recusa.replace("a nota sumiria", "a pasta sumiria") };
    partes.push(v.nome);
  }
  return { pasta: partes.join("/") };
}

/** Acha a nota de um `[[alvo]]` numa lista: pelo caminho, ou pelo nome (a mais rasa ganha), como o índice do vault. */
export class Nomes {
  private caminhos = new Map<string, string>();
  private nomes = new Map<string, string>();

  constructor(notas: { caminho: string }[]) {
    const fundo = (c: string) => c.split("/").length;
    for (const { caminho } of notas) {
      this.caminhos.set(mesmaForma(caminho), caminho);
      const n = mesmaForma(nomeDaNota(caminho));
      const ja = this.nomes.get(n);
      if (!ja || fundo(caminho) < fundo(ja) || (fundo(caminho) === fundo(ja) && caminho < ja)) this.nomes.set(n, caminho);
    }
  }

  achar(alvo: string): string | null {
    const a = mesmaForma(alvo.trim()).replace(/\.md$/, "");
    if (!a) return null;
    const exato = this.caminhos.get(`${a}.md`);
    if (exato) return exato;
    if (!a.includes("/")) return this.nomes.get(a) ?? null;
    let melhor: string | null = null;
    for (const [forma, caminho] of this.caminhos) if (forma.endsWith(`/${a}.md`) && (!melhor || caminho.length < melhor.length)) melhor = caminho;
    return melhor;
  }
}

/** O endereço de um link de Markdown que aponta para outra nota, a partir da pasta desta. Nulo quando sai da raiz. */
export function alvoRelativo(deOnde: string, href: string): string | null {
  let alvo = href.split("#")[0];
  try {
    alvo = decodeURIComponent(alvo);
  } catch {
    // Um "%" solto é do próprio nome.
  }
  const partes = alvo.startsWith("/") ? [] : pastaDaNota(deOnde).split("/").filter(Boolean);
  for (const p of alvo.split("/")) {
    if (p === "" || p === ".") continue;
    if (p === "..") {
      if (partes.length === 0) return null;
      partes.pop();
    } else partes.push(p);
  }
  return partes.join("/") || null;
}
