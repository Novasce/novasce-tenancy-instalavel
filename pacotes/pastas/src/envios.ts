import type { Arquivos } from "./arquivos";
import { textoOuNada } from "./continuar";
import { lerLeia, secao } from "./leia";
import { compararNomes, ehDia, moverSemSobrescrever, nomeDe, paiDe, partesDoNome } from "./nome";

export type EstadoDoEnvio = "a-enviar" | "aguardando-resposta" | "enviados";

const DA_PASTA = new Set(["LEIA.txt", "mensagem.txt", "enviado-em.txt"]);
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
  const leia = lerLeia((await textoOuNada(arquivos, brainDoEnvio(caminho), `${caminho}/LEIA.txt`)) ?? "");
  const volta = secao(leia, ["PRECISA VOLTAR", "DE VOLTA", "O QUE ESPERA"]);
  const primeira = volta?.linhas[0]?.toLowerCase();
  const esperaResposta = !volta ? true : primeira === undefined ? false : !NAO_ESPERA.some((n) => primeira.startsWith(n));
  const data = ((await textoOuNada(arquivos, brainDoEnvio(caminho), `${caminho}/enviado-em.txt`)) ?? "").split("\n")[0].trim();
  return {
    caminho,
    estado: nomeDe(paiDe(caminho)),
    pessoa: partes.antes,
    assunto: partes.depois,
    data: partes.data,
    anexos: (await arquivos.listar(caminho))
      .map((e) => e.nome)
      .filter((n) => !DA_PASTA.has(n) && !n.startsWith("."))
      .sort(compararNomes),
    paraQuem: secao(leia, ["PARA QUEM", "PRA QUEM"])?.linhas[0] ?? null,
    porOnde: secao(leia, ["POR ONDE"])?.linhas[0] ?? null,
    temMensagem: await arquivos.existe(`${caminho}/mensagem.txt`),
    enviadaEm: ehDia(data) ? data : null,
    disseOQueVolta: volta !== null,
    esperaResposta,
  };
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
): Promise<{ pergunta: boolean; pasta: string; gravouAData?: boolean }> {
  const envio = await lerEnvio(arquivos, caminho);
  if (!envio.disseOQueVolta && resposta === undefined) return { pergunta: true, pasta: caminho };
  const espera = envio.disseOQueVolta ? envio.esperaResposta : resposta!;
  const data = `${caminho}/enviado-em.txt`;
  const brain = brainDoEnvio(caminho);
  const gravouAData = !(await arquivos.existe(data)) && (await arquivos.trocarDentro(brain, data, null, `${hoje}\n`));
  const destino = `${paiDe(paiDe(caminho))}/${espera ? "aguardando-resposta" : "enviados"}`;
  try {
    return { pergunta: false, pasta: await moverSemSobrescrever(arquivos, brain, caminho, destino), gravouAData };
  } catch (erro) {
    if (gravouAData) await arquivos.apagarDentro(brain, data);
    throw erro;
  }
}

/** O dia do envio informado pelo app: só em Aguardando, sem data e não depois de hoje. */
export async function informarDia(arquivos: Arquivos, caminho: string, dia: string, hoje: string): Promise<{ gravou: string } | { recusa: string }> {
  if (nomeDe(paiDe(caminho)) !== "aguardando-resposta")
    return { recusa: "só a pasta em Aguardando resposta recebe o dia do envio" };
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

/** O desfazer do dia informado: apaga só esse arquivo. */
export async function desfazerDia(arquivos: Arquivos, caminho: string): Promise<void> {
  await arquivos.apagarDentro(brainDoEnvio(paiDe(caminho)), caminho);
}

/** Os blocos "MENSAGEM n" do mensagem.txt; com menos de dois, um bloco com o arquivo inteiro. */
export function blocosDaMensagem(texto: string): { titulo: string; texto: string }[] {
  const blocos: { titulo: string; linhas: string[] }[] = [];
  let logoDepoisDoTitulo = false;
  for (const linha of texto.split("\n")) {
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
