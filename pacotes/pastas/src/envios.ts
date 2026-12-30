import { apagarSeAinda, type Arquivos } from "./arquivos";
import { HISTORICO, textoOuNada } from "./continuar";
import { lerLeia, secao } from "./leia";
import { compararNomes, desfazerMover, ehDia, moverSemSobrescrever, nomeDe, paiDe, partesDoNome, pastasEm } from "./nome";
import { ARQUIVO_DA_RESPOSTA } from "./resposta";

export type EstadoDoEnvio = "a-enviar" | "aguardando-resposta" | "enviados";

const DA_PASTA = new Set(["LEIA.txt", "mensagem.txt", "enviado-em.txt", "originais", "resposta-recebida.txt", ARQUIVO_DA_RESPOSTA]);
const SUMIU = "a pasta mudou de lugar";
const NAO_ESPERA = ["nada", "nenhum", "nenhuma", "não espera", "não precisa", "sem resposta", "sem volta"];

export interface Envio {
  caminho: string;
  estado: string;
  pessoa: string;
  assunto: string | null;
  data: string | null;
  anexos: string[];
  paraQuem: string | null;
  porOnde: string | null;
  temMensagem: boolean;
  enviadaEm: string | null;
  /** O enviado-em.txt existe, mas não diz um dia. */
  dataIlegivel: boolean;
  temResposta: boolean;
  /** O que o LEIA diz que precisa voltar. */
  volta: string[];
  /** O LEIA tem a seção do que volta. */
  disseOQueVolta: boolean;
  esperaResposta: boolean;
}

/** O brain de um envio: `<brain>/envios/<estado>/<pasta>`. */
function brainDoEnvio(caminho: string): string {
  return paiDe(paiDe(paiDe(caminho)));
}

export async function lerEnvio(arquivos: Arquivos, caminho: string): Promise<Envio> {
  const partes = partesDoNome(nomeDe(caminho));
  const nomes = (await arquivos.listar(caminho)).map((e) => e.nome);
  const ler = async (nome: string) => (nomes.includes(nome) ? await textoOuNada(arquivos, brainDoEnvio(caminho), `${caminho}/${nome}`) : null);
  const [textoDoLeia, textoDaData] = await Promise.all([ler("LEIA.txt"), ler("enviado-em.txt")]);
  const leia = lerLeia(textoDoLeia ?? "");
  const volta = secao(leia, ["PRECISA VOLTAR", "DE VOLTA", "O QUE ESPERA"]);
  const primeira = volta?.linhas[0]?.toLowerCase();
  const esperaResposta = !volta ? true : primeira === undefined ? false : !NAO_ESPERA.some((n) => primeira.startsWith(n));
  const data = (textoDaData ?? "").split("\n")[0].trim();
  return {
    caminho,
    estado: nomeDe(paiDe(caminho)),
    pessoa: partes.antes,
    assunto: partes.depois,
    data: partes.data,
    anexos: nomes.filter((n) => !DA_PASTA.has(n) && !n.startsWith(".")).sort(compararNomes),
    paraQuem: secao(leia, ["PARA QUEM", "PRA QUEM"])?.linhas[0] ?? null,
    porOnde: secao(leia, ["POR ONDE"])?.linhas[0] ?? null,
    temMensagem: nomes.includes("mensagem.txt"),
    enviadaEm: ehDia(data) ? data : null,
    dataIlegivel: nomes.includes("enviado-em.txt") && !ehDia(data),
    temResposta: nomes.includes(ARQUIVO_DA_RESPOSTA),
    volta: volta?.linhas ?? [],
    disseOQueVolta: volta !== null,
    esperaResposta,
  };
}

export type ListaDeEnvios = Record<EstadoDoEnvio, Envio[]> & { quantosEnviados: number };

/** Os três estados de todos os brains: em Aguardando, quem espera há mais tempo primeiro; dos Enviados, os mais novos. */
export async function listarEnvios(arquivos: Arquivos, brains: string[]): Promise<ListaDeEnvios> {
  const lista: ListaDeEnvios = { "a-enviar": [], "aguardando-resposta": [], enviados: [], quantosEnviados: 0 };
  for (const brain of brains) {
    for (const estado of ["a-enviar", "aguardando-resposta", "enviados"] as const) {
      let nomes = await pastasEm(arquivos, `${brain}/envios/${estado}`);
      if (estado === "enviados") {
        lista.quantosEnviados += nomes.length;
        nomes = nomes.slice(-HISTORICO);
      }
      lista[estado].push(...(await Promise.all(nomes.map((n) => lerEnvio(arquivos, `${brain}/envios/${estado}/${n}`)))));
    }
  }
  lista["aguardando-resposta"].sort((a, b) => (a.enviadaEm ?? "9").localeCompare(b.enviadaEm ?? "9"));
  lista.enviados.sort((a, b) => compararNomes(nomeDe(b.caminho), nomeDe(a.caminho)));
  return lista;
}

/**
 * "Enviei": grava o dia em enviado-em.txt se ele não existe e move a pasta. Se o LEIA não diz o
 * que volta, pergunta antes (`resposta` vem da pessoa). Se mover falha, apaga a data que gravou.
 */
export async function enviei(
  arquivos: Arquivos,
  caminho: string,
  hoje: string,
  resposta?: boolean,
): Promise<{ pergunta: boolean; pasta: string; gravouAData?: boolean; dia?: string }> {
  // Gravar a data criaria a pasta de novo no lugar de onde ela saiu.
  if (!(await arquivos.existe(caminho))) throw new Error(SUMIU);
  const envio = await lerEnvio(arquivos, caminho);
  if (!envio.disseOQueVolta && resposta === undefined) return { pergunta: true, pasta: caminho };
  const espera = envio.disseOQueVolta ? envio.esperaResposta : resposta!;
  const data = `${caminho}/enviado-em.txt`;
  const brain = brainDoEnvio(caminho);
  const gravouAData = !(await arquivos.existe(data)) && (await arquivos.trocarDentro(brain, data, null, `${hoje}\n`));
  const destino = `${paiDe(paiDe(caminho))}/${espera ? "aguardando-resposta" : "enviados"}`;
  try {
    return { pergunta: false, pasta: await moverSemSobrescrever(arquivos, brain, caminho, destino), gravouAData, dia: hoje };
  } catch (erro) {
    if (gravouAData) await apagarSeAinda(arquivos, brain, data, `${hoje}\n`);
    throw erro;
  }
}

/** Devolve o envio ao lugar de antes e apaga a data só se foi o app que gravou e ninguém a mudou. */
export async function desfazerEnviei(arquivos: Arquivos, de: string, r: { pasta: string; gravouAData?: boolean; dia?: string }): Promise<void> {
  await desfazerMover(arquivos, brainDoEnvio(de), r.pasta, de);
  if (r.gravouAData) await apagarSeAinda(arquivos, brainDoEnvio(de), `${de}/enviado-em.txt`, `${r.dia}\n`);
}

/** Respondeu, ou encerrou sem resposta: a pasta vai para enviados. */
export async function fecharEnvio(arquivos: Arquivos, caminho: string): Promise<string> {
  if (!(await arquivos.existe(caminho))) throw new Error(SUMIU);
  return moverSemSobrescrever(arquivos, brainDoEnvio(caminho), caminho, `${paiDe(paiDe(caminho))}/enviados`);
}

/** O dia do envio informado pelo app: só em Aguardando, sem data e não depois de hoje. */
export async function informarDia(arquivos: Arquivos, caminho: string, dia: string, hoje: string): Promise<{ gravou: string } | { recusa: string }> {
  if (nomeDe(paiDe(caminho)) !== "aguardando-resposta")
    return { recusa: "só a pasta em Aguardando resposta recebe o dia do envio" };
  if (!(await arquivos.existe(caminho))) return { recusa: SUMIU };
  const data = `${caminho}/enviado-em.txt`;
  const brain = brainDoEnvio(caminho);
  const atual = await arquivos.lerDentro(brain, data);
  if (atual !== null) {
    return ehDia(atual.split("\n")[0].trim())
      ? { recusa: "o enviado-em.txt já existe: a data dele fica" }
      : { recusa: "o enviado-em.txt existe sem uma data AAAA-MM-DD: corrija o arquivo na pasta" };
  }
  if (!ehDia(dia)) return { recusa: "o dia do envio precisa ser AAAA-MM-DD" };
  if (dia > hoje) return { recusa: "o dia do envio não pode ser depois de hoje" };
  if (!(await arquivos.trocarDentro(brain, data, null, `${dia}\n`))) return { recusa: "o enviado-em.txt já existe: a data dele fica" };
  return { gravou: data };
}

/** O desfazer do dia informado: apaga só esse arquivo, se ele ainda diz o dia gravado. */
export async function desfazerDia(arquivos: Arquivos, caminho: string, dia: string): Promise<boolean> {
  return apagarSeAinda(arquivos, brainDoEnvio(paiDe(caminho)), caminho, `${dia}\n`);
}

/** Os blocos "MENSAGEM n" do mensagem.txt; com menos de dois, um bloco com o arquivo inteiro. */
export function blocosDaMensagem(texto: string): { titulo: string; texto: string }[] {
  const blocos: { titulo: string; linhas: string[] }[] = [];
  let logoDepoisDoTitulo = false;
  for (const linha of texto.split(/\r?\n/)) {
    const t = linha.trim();
    const titulo = /^MENSAGEM (\d{1,2})(?!\d)/.exec(t);
    if (titulo) {
      blocos.push({ titulo: "Mensagem " + t.slice("MENSAGEM ".length), linhas: [] });
      logoDepoisDoTitulo = true;
      continue;
    }
    if (logoDepoisDoTitulo && [...t].length >= 3 && /^[-=─]+$/.test(t)) {
      logoDepoisDoTitulo = false;
      continue;
    }
    logoDepoisDoTitulo = false;
    if (blocos.length) blocos[blocos.length - 1].linhas.push(linha);
  }
  if (blocos.length < 2) return [{ titulo: "Mensagem", texto: texto.trim() }];
  return blocos.map((b) => ({ titulo: b.titulo, texto: b.linhas.join("\n").trim() }));
}
