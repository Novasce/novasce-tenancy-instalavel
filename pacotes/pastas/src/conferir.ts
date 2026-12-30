// As linhas CONFERIR do cabeçalho do ORDEM.txt: a conferência sem sessão própria,
// com a hora e o que conferir. Fiz tira a linha pelo texto dela.
import type { Arquivos } from "./arquivos";
import { ARQUIVO_DA_ORDEM, mudarArquivo, type Gravacao } from "./grupos";
import { lerOrdem } from "./ordem";

export interface Conferencia {
  /** A linha exata do arquivo, sem o fim de linha: é ela que o Fiz procura e tira. */
  linha: string;
  oQue: string;
  /** AAAA-MM-DDTHH:MM, "já", ou null quando a linha não tem data. */
  vence: string | null;
}

const palavras = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

function horaDe(cabeca: string): [number, number] {
  const m = /(?<!\d)(\d{1,2})h(\d{2})?(?![0-9a-zA-Z])/.exec(cabeca);
  if (m && Number(m[1]) < 24) return [Number(m[1]), Number(m[2] ?? 0)];
  if (cabeca.toLowerCase().includes("fim da tarde")) return [16, 0];
  const ps = palavras(cabeca);
  return [ps.includes("manhã") ? 8 : ps.includes("tarde") ? 12 : ps.includes("noite") ? 18 : 0, 0];
}

/** A primeira data dd/mm; sem o ano, o mais perto de agora. */
function quando(fora: string, cabeca: string, agora: string): string | null {
  const m = /(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?![\d/])/.exec(fora);
  if (!m) return null;
  const [dia, mes] = [Number(m[1]), Number(m[2])];
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null;
  const hoje = Date.parse(`${agora}Z`);
  const ano = Number(agora.slice(0, 4));
  const longe = (a: number) => Math.abs(Date.UTC(a, mes - 1, dia) - hoje);
  const certo = m[3] ? Number(m[3]) : [ano - 1, ano, ano + 1].reduce((a, b) => (longe(b) < longe(a) ? b : a));
  const [h, min] = horaDe(cabeca);
  return new Date(Date.UTC(certo, mes - 1, dia, h, min)).toISOString().slice(0, 16);
}

function lerLinha(linha: string, agora: string): Conferencia | null {
  const resto = /^CONFERIR(?![\p{L}\p{N}])(.*)$/u.exec(linha.normalize("NFC").trim())?.[1];
  if (resto === undefined) return null;
  // A cabeça vai até o primeiro ":" fora de parênteses; a data que vale também está fora deles.
  let fundo = 0;
  let fora = "";
  let i = 0;
  for (; i < resto.length && !(resto[i] === ":" && fundo === 0); i++) {
    if (resto[i] === "(") fundo++;
    else if (resto[i] === ")") fundo = Math.max(0, fundo - 1);
    else if (fundo === 0) fora += resto[i];
  }
  if (!fora.trim()) return null;
  const cabeca = resto.slice(0, i).trim();
  return { linha, oQue: resto.slice(i + 1).trim() || cabeca, vence: palavras(fora)[0] === "já" ? "já" : quando(fora, cabeca, agora) };
}

/** As conferências do ORDEM.txt. `agora` é a hora do lugar, AAAA-MM-DDTHH:MM. */
export function lerConferencias(texto: string, agora: string): Conferencia[] {
  return lerOrdem(texto).cabecalho.flatMap((l) => lerLinha(l, agora) ?? []);
}

export function venceu(c: Conferencia, agora: string): boolean {
  return c.vence === "já" || (c.vence !== null && c.vence <= agora);
}

/** O texto sem a linha, com o resto byte a byte; null quando ela não está mais no cabeçalho. */
export function tirarDaOrdem(linha: string, texto: string): string | null {
  let inicio = 0;
  for (const crua of texto.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const limpa = crua.replace(/\r?\n$/, "");
    if (limpa.trim().startsWith("## ")) return null;
    if (limpa === linha) return texto.slice(0, inicio) + texto.slice(inicio + crua.length);
    inicio += crua.length;
  }
  return null;
}

/** Fiz: tira a linha do arquivo como ele está agora. Null: outra sessão já tirou ou mudou a linha. */
export function conferenciaFeita(arquivos: Arquivos, brain: string, linha: string): Promise<Gravacao | null> {
  return mudarArquivo(arquivos, brain, ARQUIVO_DA_ORDEM, (texto) => {
    const depois = tirarDaOrdem(linha, texto);
    if (depois !== null && texto.includes("\uFFFD")) throw new Error("a ordem tem letra que não dá para ler (não está em UTF-8)");
    return depois ?? texto;
  });
}
