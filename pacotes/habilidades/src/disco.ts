// As habilidades no disco: `.agents/skills/<nome>/SKILL.md`, dentro de cada cérebro. Listar só
// lê. Instalar faz nascer um arquivo e nunca grava por cima; desfazer tira só o que ainda é igual.
import { HABILIDADES } from "@novasce/dia";
import { mesmoLugar, nomeQueVale } from "@novasce/notas";
import { apagarSeAinda, ForaDaRaiz, type Arquivos } from "@novasce/pastas";
import { lerHabilidade, type Lida } from "./ler";

export const PASTA_DAS_HABILIDADES = ".agents/skills";
export const HABILIDADES_POR_CEREBRO = 300;
/** Uma habilidade é um passo a passo: acima disto não se instala por aqui. */
export const LETRAS_PARA_INSTALAR = 256 * 1024;
const DE_UMA_VEZ = 16;

type Sistema = "linux" | "windows";

export interface Habilidade {
  /** O nome da pasta, no disco: é por ele que se instala e se pede. */
  pasta: string;
  /** O caminho do arquivo dentro do cérebro. */
  caminho: string;
  /** O texto inteiro; null quando não deu para ler. */
  texto: string | null;
  lida: Lida;
  /** O que mais há na pasta dela. Não vai junto quando se instala em outro cérebro. */
  outros: number;
  /** Por que não se pede à IA; null quando se pede. */
  naoUsa: string | null;
  /** Por que não se leva a outro cérebro; null quando se leva. */
  naoInstala: string | null;
}

export interface DoCerebro {
  habilidades: Habilidade[];
  /** Há mais do que aparece. */
  cortou: boolean;
}

const caminhoDe = (pasta: string): string => `${PASTA_DAS_HABILIDADES}/${pasta}/SKILL.md`;
const motivo = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const ehOArquivo = (nome: string, sistema: Sistema): boolean => (sistema === "windows" ? nome.toUpperCase() === "SKILL.MD" : nome === "SKILL.md");

function montar(pasta: string, texto: string | null, outros: number, sistema: Sistema, naoLeu: string | null): Habilidade {
  const lida: Lida = texto === null ? { nome: null, frase: "", passos: [], aviso: naoLeu } : lerHabilidade(texto);
  const vale = nomeQueVale(pasta, sistema);
  const nomeRuim = "nome" in vale && vale.nome === pasta.normalize("NFC") ? null : "O nome da pasta tem sinais que o pedido não leva.";
  const naoUsa = naoLeu ?? (texto?.trim() ? nomeRuim : "O arquivo está vazio.");
  const naoInstala = naoUsa ?? (texto!.includes("\uFFFD") ? "O arquivo tem letras que não se leem, e a cópia sairia diferente." : texto!.length > LETRAS_PARA_INSTALAR ? "O arquivo passa de 256 KB." : null);
  return { pasta, caminho: caminhoDe(pasta), texto, lida, outros, naoUsa, naoInstala };
}

/** Uma habilidade que ainda não está em disco, com o nome e o texto que a pessoa deixou. */
export const habilidadeCom = (pasta: string, texto: string, sistema: Sistema): Habilidade => montar(pasta, texto, 0, sistema, null);

async function lerUma(arquivos: Arquivos, raiz: string, pasta: string, sistema: Sistema): Promise<Habilidade | null> {
  const onde = `${raiz}/${PASTA_DAS_HABILIDADES}/${pasta}`;
  let outros = 0;
  try {
    const dentro = await arquivos.listar(onde);
    // A pasta vazia é o que sobra de uma instalação desfeita.
    if (!dentro.length) return null;
    const tem = dentro.some((e) => !e.pasta && ehOArquivo(e.nome, sistema));
    outros = dentro.length - Number(tem);
    const texto = tem ? await arquivos.lerDentro(raiz, `${onde}/SKILL.md`) : null;
    return montar(pasta, texto, outros, sistema, texto === null ? "A pasta não tem o arquivo SKILL.md." : null);
  } catch (e) {
    return montar(pasta, null, outros, sistema, e instanceof ForaDaRaiz ? "É um atalho para fora deste cérebro, e o Tenancy não lê." : `Não deu para ler: ${motivo(e)}.`);
  }
}

/** O que há em cada pasta de habilidade, na ordem do nome. Uma que não se lê não esconde as outras. */
export async function listarHabilidades(arquivos: Arquivos, raiz: string, sistema: Sistema): Promise<DoCerebro> {
  const pastas = (await arquivos.listar(`${raiz}/${PASTA_DAS_HABILIDADES}`))
    .filter((e) => e.pasta && !e.nome.startsWith("."))
    .map((e) => e.nome)
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  const habilidades: Habilidade[] = [];
  const vao = pastas.slice(0, HABILIDADES_POR_CEREBRO);
  for (let i = 0; i < vao.length; i += DE_UMA_VEZ) {
    const lidas = await Promise.all(vao.slice(i, i + DE_UMA_VEZ).map((p) => lerUma(arquivos, raiz, p, sistema)));
    habilidades.push(...lidas.filter((h) => h !== null));
  }
  return { habilidades, cortou: pastas.length > vao.length };
}

/**
 * As que o aplicativo leva e servem a qualquer pessoa. Os textos são os do pacote `dia`; os dois
 * briefings que falam da rotina de uma empresa só ficam de fora.
 */
export function habilidadesDoAplicativo(sistema: Sistema): Habilidade[] {
  return ["briefing-do-dia", "briefing-de-vendas"].map((id) => montar(id, HABILIDADES[id], 0, sistema, null));
}

export type NoDestino =
  /** Nada com este nome: o arquivo nasce em `caminho`. */
  | { tipo: "livre"; caminho: string }
  | { tipo: "igual"; caminho: string }
  | { tipo: "diferente"; caminho: string; texto: string }
  /** O lugar não recebe a habilidade, e por quê. */
  | { tipo: "ocupado"; caminho: string; porque: string };

/** O que há no cérebro com o nome desta habilidade. Só lê. */
export async function olharDestino(arquivos: Arquivos, raiz: string, h: Pick<Habilidade, "pasta" | "texto">, sistema: Sistema): Promise<NoDestino> {
  const novo = h.pasta.normalize("NFC");
  let caminho = caminhoDe(novo);
  const ocupado = (porque: string): NoDestino => ({ tipo: "ocupado", caminho, porque });
  try {
    const la = (await arquivos.listar(`${raiz}/${PASTA_DAS_HABILIDADES}`)).find((e) => mesmoLugar(e.nome, sistema) === mesmoLugar(novo, sistema));
    if (!la) return (await arquivos.existe(`${raiz}/${PASTA_DAS_HABILIDADES}/${novo}`)) ? ocupado("Já existe um atalho com este nome, que não abre.") : { tipo: "livre", caminho };
    caminho = caminhoDe(la.nome);
    if (!la.pasta) return ocupado("Já existe um arquivo com este nome, no lugar da pasta.");
    const dentro = await arquivos.listar(`${raiz}/${PASTA_DAS_HABILIDADES}/${la.nome}`);
    if (!dentro.some((e) => ehOArquivo(e.nome, sistema))) return dentro.length ? ocupado("Já existe uma pasta com este nome, com outras coisas dentro.") : { tipo: "livre", caminho };
    const texto = await arquivos.lerDentro(raiz, `${raiz}/${caminho}`);
    if (texto === null) return ocupado("O que há com este nome não é um arquivo de texto.");
    return texto === h.texto ? { tipo: "igual", caminho } : { tipo: "diferente", caminho, texto };
  } catch (e) {
    return ocupado(e instanceof ForaDaRaiz ? "O lugar é um atalho para fora deste cérebro." : `Não deu para olhar: ${motivo(e)}.`);
  }
}

/**
 * Faz nascer o arquivo, com o texto que a pessoa viu. Quem decide é o disco, na hora: se algo
 * nasceu ali desde a leitura, nada se grava e a resposta diz o que há.
 */
export async function instalar(arquivos: Arquivos, raiz: string, h: Habilidade, sistema: Sistema): Promise<{ instalou: true; caminho: string } | { instalou: false; ha: NoDestino }> {
  const ha = await olharDestino(arquivos, raiz, h, sistema);
  if (h.naoInstala || h.texto === null) return { instalou: false, ha: { tipo: "ocupado", caminho: ha.caminho, porque: h.naoInstala ?? "Não há texto para instalar." } };
  if (ha.tipo !== "livre") return { instalou: false, ha };
  try {
    if (await arquivos.trocarDentro(raiz, `${raiz}/${ha.caminho}`, null, h.texto)) return { instalou: true, caminho: ha.caminho };
  } catch (e) {
    return { instalou: false, ha: { tipo: "ocupado", caminho: ha.caminho, porque: e instanceof ForaDaRaiz ? "O lugar é um atalho para fora deste cérebro." : `O disco não gravou: ${motivo(e)}.` } };
  }
  const agora = await olharDestino(arquivos, raiz, h, sistema);
  return { instalou: false, ha: agora.tipo === "livre" ? { tipo: "ocupado", caminho: ha.caminho, porque: "Outro programa mexeu nesta pasta agora. Tente de novo." } : agora };
}

/** Tira o arquivo só se ele ainda é, letra por letra, o que foi instalado. A pasta vazia fica. */
export async function desinstalar(arquivos: Arquivos, raiz: string, caminho: string, texto: string): Promise<"saiu" | "mudou" | "nao-esta"> {
  if (await apagarSeAinda(arquivos, raiz, `${raiz}/${caminho}`, texto)) return "saiu";
  return (await arquivos.lerDentro(raiz, `${raiz}/${caminho}`)) === null ? "nao-esta" : "mudou";
}
