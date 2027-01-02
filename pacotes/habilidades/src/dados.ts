// O que, num texto, pode ser de um cliente: nome, contato, endereço, documento, valor, caminho e
// nome de arquivo. Só acha o que tem forma: não lê sentido, e por isso a pessoa lê tudo antes do
// sim. Na dúvida marca: um achado a mais custa uma palavra, um a menos leva um dado embora.
import { dobrar } from "@novasce/notas";

export type TipoDeDado = "cliente" | "email" | "perfil" | "site" | "caminho" | "arquivo" | "documento" | "telefone" | "numero" | "valor" | "chave" | "escondida";

export const NOME_DO_DADO: Record<TipoDeDado, string> = {
  cliente: "Nome do cliente",
  email: "E-mail",
  perfil: "Perfil",
  site: "Endereço de site",
  caminho: "Caminho",
  arquivo: "Arquivo ou pasta",
  documento: "Documento",
  telefone: "Telefone",
  numero: "Número comprido",
  valor: "Valor em dinheiro",
  chave: "Chave ou senha",
  escondida: "Letra que não aparece",
};

export interface Achado {
  tipo: TipoDeDado;
  inicio: number;
  fim: number;
  texto: string;
}

/** O que se sabe do primeiro cliente, para procurar no texto. */
export interface DoPrimeiro {
  /** O nome do cérebro e os que a pessoa disse. Cada palavra deles também conta. */
  nomes: string[];
  /** Os nomes dos arquivos e das pastas dele. */
  arquivos: string[];
}

/** Palavras que não dizem de quem é, e os nomes das ferramentas. */
const DE_TODOS = new Set("a o e as os um uma de da do das dos em no na nos nas com por para ao aos sem que the of and ltda mei eireli claude codex chatgpt gemini tenancy".split(" "));
/** O que o próprio aplicativo e as ferramentas põem em qualquer cérebro. */
const DO_APLICATIVO = new Set("claude.md agents.md gemini.md skill.md skills continuar a-continuar em-espera continuados envios a-enviar aguardando-resposta enviados ordem.txt leia.txt prompt.txt mensagem.txt resposta.txt enviado-em.txt".split(" "));
const DE_ARQUIVO = new Set("md txt pdf csv tsv xls xlsx ods doc docx odt ppt pptx odp png jpg jpeg gif webp svg heic mp3 m4a wav ogg mp4 mov zip rar json yaml yml toml xml html htm css js ts tsx py sh ps1 sql db log eml ics vcf psd ai fig key pages numbers".split(" "));

const NUMERAL = "(?:uma?|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|[cq]u?atorze|quinze|dez[ae]\\p{L}+|dezoito|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|\\p{L}+entos|mil|milh(?:ão|ões))";
const MOEDA = "(?:reais|real|d[oó]lar(?:es)?|euros?|centavos?)(?!\\p{L})";

const FORMAS: [TipoDeDado, RegExp][] = [
  ["escondida", /[\p{Cf}\p{Co}\u115F\u1160\u3164]+/gu],
  ["chave", /(?<![\w-])(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{20,}/g],
  ["chave", /(?<!\p{L})(?:senha|password|token|chave|secret|api[_ -]?key)[ \t]*(?:[:=]|é )[ \t]*\S+/giu],
  ["email", /(?<![^\s@<>()[\]"'`,;])[^\s@<>()[\]"'`,;]+@[^\s@<>()[\]"'`,;]+/g],
  ["perfil", /(?<![^\s<>()[\]"'`,;])@[^\s@<>()[\]"'`,;]+/g],
  ["site", /(?<![\p{L}\p{N}+.-])[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`]+|(?<!\p{L})www\.[^\s<>"'`]+/giu],
  ["site", /(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])/g],
  ["arquivo", /\[\[[^\]\n]+\]\]/g],
  ["arquivo", /(?<=\]\()[^)\n]+(?=\))/g],
  ["documento", /(?<![A-Z0-9])[A-Z0-9]{2}\.?[A-Z0-9]{3}\.?[A-Z0-9]{3}\/[A-Z0-9]{4}-?\d{2}(?!\d)/gi],
  ["documento", /(?<!\d)\d{3}\.\d{3}\.\d{3}-?\d{2}(?!\d)/g],
  ["documento", /(?<!\d)\d{1,2}\.\d{3}\.\d{3}-[\dX](?![\dA-Z])/gi],
  ["valor", /(?:(?:R|US?)?\$|€|£|(?<!\p{L})(?:BRL|USD|EUR))[ \u00A0]*\d[\d.,]*(?:[ \u00A0]*(?:mil|milh(?:ão|ões))(?!\p{L}))?/giu],
  ["valor", new RegExp(`(?<![\\d.,])\\d[\\d.,]*[ \\u00A0]*(?:mil|milh(?:ão|ões))(?!\\p{L})(?:[ \\u00A0]+(?:de[ \\u00A0]+)?${MOEDA})?|(?<![\\d.,])\\d[\\d.,]*[ \\u00A0]*${MOEDA}`, "giu")],
  ["valor", new RegExp(`(?<!\\p{L})${NUMERAL}(?:\\s+(?:e\\s+)?${NUMERAL})*\\s+(?:de\\s+)?${MOEDA}`, "giu")],
  ["valor", /(?<![\d.,])\d{1,3}(?:\.?\d{3})*,\d{2}(?!\d)/g],
];

const DATA = /(?<!\d)(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})(?!\d)/g;
/** Cinco algarismos ou mais, com o que costuma separar: telefone, documento, CEP, conta, contrato. */
const COMPRIDO = /\+?\(?\d(?:[ \u00A0().\/-]{0,2}\d){4,}/g;
const COM_PONTO = /(?<![\p{L}\p{N}_.-])[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*\.(\p{L}[\p{L}\p{N}]{1,9})(?![\p{L}\p{N}])/gu;
const COM_BARRA = /(?<![^\s"'`<>()[\],;|])[^\s"'`<>()[\],;|]*[\\/][^\s"'`<>()[\],;|]*/g;

function porForma(texto: string): Achado[] {
  const achados: Achado[] = [];
  const NO_FIM = /[.:!?*_]+$/;
  const por = (tipo: TipoDeDado, inicio: number, t: string) => void (t && achados.push({ tipo, inicio, fim: inicio + t.length, texto: t }));
  for (const [tipo, forma] of FORMAS) for (const m of texto.matchAll(forma)) por(tipo, m.index, tipo === "email" || tipo === "perfil" || tipo === "site" ? m[0].replace(NO_FIM, "") : m[0]);
  // A data não é telefone: sai da conta sem mexer na posição do resto.
  for (const m of texto.replace(DATA, (d) => "\n".repeat(d.length)).matchAll(COMPRIDO)) {
    const n = m[0].replace(/\D/g, "").length;
    por(n >= 8 && n <= 13 ? "telefone" : "numero", m.index, m[0]);
  }
  for (const m of texto.matchAll(COM_PONTO)) if (!DO_APLICATIVO.has(m[0].toLowerCase()) && m[0].toLowerCase() !== "p.ex") por(DE_ARQUIVO.has(m[1].toLowerCase()) ? "arquivo" : "site", m.index, m[0]);
  for (const m of texto.matchAll(COM_BARRA)) {
    const t = m[0].replace(NO_FIM, "");
    const barras = t.match(/[\\/]/g)?.length ?? 0;
    const data = /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(t);
    if (!data && /[^\\/]/.test(t) && (barras > 1 || /^(?:~|\.{1,2}|[A-Za-z]:)[\\/]/.test(t) || /[\\/]$/.test(t))) por("caminho", m.index, t);
  }
  return achados;
}

interface Palavra {
  inicio: number;
  fim: number;
  /** Sem acento e em minúscula. */
  p: string;
  maiuscula: boolean;
}

function palavrasDe(t: string): Palavra[] {
  return [...t.matchAll(/[\p{L}\p{N}\p{M}]+/gu)].map((m) => ({ inicio: m.index, fim: m.index + m[0].length, p: dobrar(m[0]), maiuscula: /^\p{Lu}/u.test(m[0]) }));
}

const semExtensao = (nome: string): string => nome.replace(/(?<=.)\.[\p{L}\p{N}]{1,9}$/u, "");

/** Os nomes que se conhecem, com ou sem acento, em qualquer caixa e com qualquer sinal entre as palavras. */
function porNome(texto: string, de: DoPrimeiro): Achado[] {
  const inteiros = new Map<string, { palavras: string[]; tipo: TipoDeDado }[]>();
  const juntos = new Map<string, TipoDeDado>();
  const partes = new Set<string>();
  const partesDeArquivo = new Set<string>();
  const entra = (nome: string, tipo: TipoDeDado): void => {
    const palavras = palavrasDe(nome).map((x) => x.p);
    const junto = palavras.join("");
    if (junto.length < 2 || (palavras.length === 1 && DE_TODOS.has(junto)) || (tipo === "arquivo" && /^\d{1,3}$/.test(junto))) return;
    inteiros.set(palavras[0], [...(inteiros.get(palavras[0]) ?? []), { palavras, tipo }]);
    if (palavras.length > 1 && !juntos.has(junto)) juntos.set(junto, tipo);
  };
  const doCliente: string[] = [];
  for (const nome of de.nomes) {
    entra(nome, "cliente");
    const palavras = palavrasDe(nome).map((x) => x.p);
    if (palavras.join("").length >= 5) doCliente.push(palavras.join(""));
    for (const p of palavras) if (p.length > 2 && !DE_TODOS.has(p)) partes.add(p);
  }
  for (const nome of new Set(de.arquivos)) {
    if (DO_APLICATIVO.has(nome.toLowerCase())) continue;
    entra(semExtensao(nome), "arquivo");
    for (const x of palavrasDe(semExtensao(nome))) if (x.maiuscula && x.p.length > 2 && !DE_TODOS.has(x.p)) partesDeArquivo.add(x.p);
  }
  const achados: Achado[] = [];
  const t = palavrasDe(texto);
  const por = (tipo: TipoDeDado, inicio: number, fim: number) => void achados.push({ tipo, inicio, fim, texto: texto.slice(inicio, fim) });
  t.forEach((x, i) => {
    for (const { palavras, tipo } of inteiros.get(x.p) ?? []) {
      const ate = t[i + palavras.length - 1];
      if (ate && palavras.every((p, k) => t[i + k].p === p && (k === 0 || t[i + k].inicio - t[i + k - 1].fim <= 4))) por(tipo, x.inicio, ate.fim);
    }
    const junto = juntos.get(x.p);
    if (junto) por(junto, x.inicio, x.fim);
    if (partes.has(x.p) || doCliente.some((n) => x.p.includes(n))) por("cliente", x.inicio, x.fim);
    // A palavra com maiúscula no meio da frase costuma ser nome próprio: basta ela estar no nome de um arquivo.
    else if (x.maiuscula && partesDeArquivo.has(x.p) && !/(?:^|[\n.!?:;])[^\p{L}\p{N}]*$/u.test(texto.slice(Math.max(0, x.inicio - 40), x.inicio))) por("arquivo", x.inicio, x.fim);
  });
  return achados;
}

/** Tudo o que pode ser do primeiro cliente, na ordem do texto. O que se encosta vira um achado só. */
export function procurarDados(texto: string, de: DoPrimeiro): Achado[] {
  // A marca do começo do arquivo não é de ninguém.
  const t = texto.replace(/^\uFEFF/, " ");
  const todos = [...porForma(t), ...porNome(t, de)].sort((a, b) => a.inicio - b.inicio || b.fim - a.fim);
  const juntos: (Achado & { maior: number })[] = [];
  for (const a of todos) {
    const antes = juntos.at(-1);
    const tamanho = a.fim - a.inicio;
    // O caminho que um espaço partiu: as duas metades só têm a barra no meio.
    if (!antes || (a.inicio >= antes.fim && !/^[\\/]$/.test(t.slice(antes.fim, a.inicio)))) juntos.push({ ...a, maior: tamanho });
    else {
      if (tamanho > antes.maior) Object.assign(antes, { tipo: a.tipo, maior: tamanho });
      antes.fim = Math.max(antes.fim, a.fim);
    }
  }
  return juntos.map(({ tipo, inicio, fim }) => ({ tipo, inicio, fim, texto: texto.slice(inicio, fim) }));
}

/** Troca um achado, e só ele, pelo que a pessoa escreveu; vazio, tira, com o espaço que sobraria. */
export function trocarDado(texto: string, a: Achado, por: string): string {
  const antes = texto.slice(0, a.inicio);
  const depois = texto.slice(a.fim);
  return por === "" && /[ \t]$/.test(antes) && /^(?:[\s,.;:!?)]|$)/.test(depois) ? antes.slice(0, -1) + depois : antes + por + depois;
}
