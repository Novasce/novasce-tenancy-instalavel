// O título e o porquê que vão ao Tenancy. Quem os escreveu foi a IA: é texto de fora. Daqui sai uma
// linha só, sem caminho, sem nome de pasta, sem trecho do pedido e sem nada que pareça uma chave.

/** O que é do computador e não pode sair: os caminhos inteiros e os nomes das pastas. */
export interface DoComputador {
  caminhos: string[];
  pastas: string[];
}

const SAIU = "(caminho retirado)";
const literal = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Da raiz do disco, da casa, de uma unidade do Windows, da rede ou `file://`. */
const ABSOLUTO = /(^|[^\p{L}\p{N}/\\])(?:file:\/\/|~[\\/]|\/(?=[\p{L}\p{N}._-]+\/)|[A-Za-z]:[\\/]|\\\\)[^\s"”'’`*)\]]*/gu;
/** Uma pasta da raiz, sozinha. */
const DA_RAIZ = /(^|[^\p{L}\p{N}/\\])\/(?:Users|home|Volumes|private|tmp|var|etc|opt|root|mnt|srv|usr)(?![\p{L}\p{N}_-])/giu;
/** `a/b/c` ou `a/b.txt`. Duas palavras com uma barra (`e/ou`) e as datas ficam. */
const RELATIVO = /[\p{L}\p{N}._-]+(?:[\\/][\p{L}\p{N}._-]+)+[\\/]?/gu;
/** Comprido demais para ser palavra: uma chave, um token, um identificador. */
const CHAVE = /[A-Za-z0-9_+=-]{32,}/g;

function semCaminho(texto: string, c: DoComputador): string {
  let t = texto;
  for (const caminho of [...c.caminhos].filter((x) => x.length > 1).sort((a, b) => b.length - a.length)) {
    t = t.replace(new RegExp(`${literal(caminho.normalize("NFC"))}[^\\s"”'’\`*)\\]]*`, "giu"), SAIU);
  }
  t = t.replace(ABSOLUTO, `$1${SAIU}`).replace(DA_RAIZ, `$1${SAIU}`);
  t = t.replace(RELATIVO, (m) => {
    const partes = m.split(/[\\/]/).filter(Boolean);
    if (partes.every((p) => /^\d+$/.test(p))) return m;
    return partes.length > 2 || /\.[A-Za-z]\w{0,7}$/.test(m) ? SAIU : m;
  });
  for (const pasta of c.pastas.filter((x) => [...x].length > 2)) {
    t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${literal(pasta.normalize("NFC"))}(?![\\p{L}\\p{N}])`, "giu"), "(pasta)");
  }
  return t;
}

/** Até `teto`, com reticências. Conta como a API (UTF-16) e não parte uma letra no meio. */
function cortar(texto: string, teto: number): string {
  if (texto.length <= teto) return texto;
  let saida = "";
  for (const letra of texto) {
    if (saida.length + letra.length > teto - 1) break;
    saida += letra;
  }
  return `${saida.trimEnd()}…`;
}

export function textoParaFora(cru: string, teto: number, c: DoComputador): string {
  const umaLinha = cru
    .normalize("NFC")
    .replace(/\s+/gu, " ")
    // Controle, formato e direção: o que some à vista ou inverte a leitura.
    .replace(/\p{C}/gu, "")
    .replace(/(\p{M}{2})\p{M}+/gu, "$1");
  return cortar(semCaminho(umaLinha, c).replace(CHAVE, "(retirado)").trim(), teto);
}

const junto = (t: string) => t.normalize("NFC").replace(/\s+/gu, " ").trim().toLowerCase();

/** As linhas do porquê que não repetem o texto do pedido: esse não sai do computador. */
export function semOPedido(linhas: string[], pedido: string): string[] {
  const inteiro = junto(pedido);
  return linhas.filter((l) => {
    // Frase por frase: uma linha pode juntar o porquê e um trecho copiado.
    const frases = junto(l).split(/(?<=[.!?;:])\s+/);
    return !frases.some((f) => f.length >= 20 && inteiro.includes(f));
  });
}
