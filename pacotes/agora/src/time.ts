// O que o time espera da pessoa: a folga que ela decide e a enquete que ela responde.
// O tipo e o motivo de uma ausência podem ser dado de saúde, e o Agora fica à vista de
// quem passa: daqui saem só o nome, as datas e, quando não é de saúde, o tipo.
import { item, type ItemDoAgora } from "./agora";
import { dia, hora, instante, objeto, texto } from "./hora";

export interface Folga {
  id: string;
  nome: string;
  tipo: string;
  /** "2027-01-07", os dois inclusivos. */
  de: string;
  ate: string;
  dias: number | null;
  quando: number | null;
}

export interface Enquete {
  id: string;
  titulo: string;
  criador: string | null;
  perguntas: number;
  fecha: number | null;
  quando: number | null;
  /** A pergunta que se responde com um toque; null quando ela não cabe na linha. */
  toque: PerguntaDeUmToque | null;
}
export interface PerguntaDeUmToque {
  id: string;
  titulo: string;
  opcoes: { id: string; rotulo: string }[];
}

const NOME_DA_AUSENCIA: Record<string, string> = { FOLGA: "Folga", FERIAS: "Férias", PROVAS: "Provas" };

/** O dia civil de uma data da API ("2027-01-07T00:00:00.000Z"). */
export const diaCivil = (v: unknown): string | null => (typeof v === "string" ? (/^\d{4}-\d{2}-\d{2}/.exec(v)?.[0] ?? null) : null);
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** `GET /absences/pending`: os pedidos que esta pessoa decide. */
export function lerFolgas(bruto: unknown): Folga[] | null {
  if (!Array.isArray(bruto)) return null;
  return bruto.flatMap((b): Folga[] => {
    const f = objeto(b);
    const [id, nome, de, ate] = [texto(f?.id), texto(objeto(f?.person)?.name), diaCivil(f?.startsOn), diaCivil(f?.endsOn)];
    if (!f || f.status !== "PENDENTE" || !id || !nome || !de || !ate) return [];
    return [{ id, nome, tipo: NOME_DA_AUSENCIA[String(f.kind)] ?? "Ausência", de, ate, dias: typeof f.days === "number" ? f.days : null, quando: instante(f.createdAt) }];
  });
}

/** `GET /team-polls`: as abertas que chamaram a pessoa e ela ainda não respondeu. */
export function lerEnquetes(bruto: unknown): Enquete[] | null {
  if (!Array.isArray(bruto)) return null;
  return bruto.flatMap((b): Enquete[] => {
    const e = objeto(b);
    const id = texto(e?.id);
    if (!e || !id || e.status !== "open" || e.isParticipant !== true || e.myAnswerAt) return [];
    return [
      {
        id,
        titulo: texto(e.title) ?? "Sem título",
        criador: texto(objeto(e.createdBy)?.name),
        perguntas: typeof e.questionCount === "number" ? e.questionCount : 0,
        fecha: instante(e.closesAt),
        quando: instante(e.createdAt),
        toque: null,
      },
    ];
  });
}

const OPCOES_NA_LINHA = 3;
/** As letras de todas as opções juntas: é o que cabe nos botões sem cortar nenhuma. */
const LETRAS_NA_LINHA = 24;

/**
 * `GET /team-polls/:id`: a pergunta que se responde com um toque. Uma só, de escolha, com tudo à
 * vista: se há contexto, dica, imagem ou opção que não cabe, a pessoa responde lendo na web.
 */
export function perguntaDeUmToque(bruto: unknown): PerguntaDeUmToque | null {
  const e = objeto(bruto);
  const config = objeto(e?.config);
  if (!e || !config || e.canAnswer !== true || e.myAnswer || texto(e.intro)) return null;
  if (!Array.isArray(config.questions) || config.questions.length !== 1 || !Array.isArray(config.context) || config.context.length) return null;
  const q = objeto(config.questions[0]);
  const [id, titulo] = [texto(q?.id), texto(q?.title)];
  if (!q || !id || !titulo || q.kind !== "single" || texto(q.hint) || !Array.isArray(q.options)) return null;
  const opcoes = q.options.map((b) => {
    const o = objeto(b);
    const [oid, rotulo] = [texto(o?.id), texto(o?.label)];
    return o && oid && rotulo && !texto(o.detail) && !o.image ? { id: oid, rotulo } : null;
  });
  if (opcoes.length < 2 || opcoes.length > OPCOES_NA_LINHA || !opcoes.every((o) => o !== null)) return null;
  if (opcoes.reduce((n, o) => n + [...o.rotulo].length, 0) > LETRAS_NA_LINHA) return null;
  return { id, titulo, opcoes };
}

interface Leitura {
  casa: string | null;
  vistoEm: number | null;
  semConexao: boolean;
}

export function dasFolgas(folgas: Folga[], o: Leitura): ItemDoAgora[] {
  return folgas.map((f) => {
    const oque = `${f.tipo} de ${f.nome}`;
    // "As férias", "as provas", "a folga".
    const artigo = f.tipo === "Férias" || f.tipo === "Provas" ? (["As", "foram", "s"] as const) : (["A", "foi", ""] as const);
    const feito = (verbo: string) => `${artigo[0]} ${f.tipo.toLowerCase()} de ${f.nome} ${artigo[1]} ${verbo}${artigo[2]}.`;
    const resposta = (aprovar: boolean) => ({ tipo: "folga", id: f.id, aprovar, de: f.de, ate: f.ate }) as const;
    return item({
      id: `folga-${f.id}`,
      tipo: "folga",
      linha: o.casa,
      titulo: `${oque}: ${f.de === f.ate ? ddmm(f.de) : `${ddmm(f.de)} a ${ddmm(f.ate)}`}`,
      apoio: `${f.dias === null ? "" : f.dias === 1 ? "1 dia. " : `${f.dias} dias corridos. `}Detalhes na web.`,
      verbo: "Abrir o pedido",
      leva: { tipo: "web", rota: `/time?ausencia=${encodeURIComponent(f.id)}` },
      desde: f.quando,
      esperaConexao: o.semConexao,
      vistoEm: o.vistoEm,
      respostas: [
        { rotulo: "Aprovar", oque, vai: "Aprova", feito: feito("aprovada"), resposta: resposta(true) },
        { rotulo: "Recusar", oque, vai: "Recusa", feito: feito("recusada"), resposta: resposta(false) },
      ],
    });
  });
}

export function dasEnquetes(enquetes: Enquete[], o: Leitura): ItemDoAgora[] {
  return enquetes.map((e) => {
    const titulo = e.toque?.titulo ?? e.titulo;
    const partes = [`Enquete${e.criador ? ` de ${e.criador}` : ""}${titulo === e.titulo ? "" : `: ${e.titulo}`}${e.perguntas > 1 ? `, com ${e.perguntas} perguntas` : ""}`, ...(e.fecha === null ? [] : [`Fecha em ${ddmm(dia(e.fecha))} às ${hora(e.fecha)}`])];
    return item({
      id: `enquete-${e.id}`,
      tipo: "enquete",
      linha: null,
      titulo,
      apoio: partes.map((p) => (/[.!?]$/.test(p) ? p : `${p}.`)).join(" "),
      verbo: "Abrir a enquete",
      leva: { tipo: "web", rota: `/time/enquetes/${encodeURIComponent(e.id)}` },
      desde: e.quando,
      esperaConexao: o.semConexao,
      vistoEm: o.vistoEm,
      respostas: (e.toque?.opcoes ?? []).map((x) => ({
        rotulo: x.rotulo,
        oque: titulo,
        vai: `Responde “${x.rotulo}”`,
        feito: `Enquete respondida: ${x.rotulo}.`,
        resposta: { tipo: "enquete", id: e.id, pergunta: e.toque!.id, opcao: x.id, rotulo: x.rotulo } as const,
      })),
    });
  });
}
