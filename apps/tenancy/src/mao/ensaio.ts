// A mão de ensaio: um host de mentira com dados fictícios, a pessoa `lia`. É a
// que o CI, o autoteste e o `npm run dev` usam. Nada aqui toca a máquina.
import { gitDosFeitos, type FeitoDeEnsaio } from "./feitos-de-ensaio";
import type { Conferida, MaoDaAtualizacao, Modo } from "@novasce/atualizar";
import { notasNaMemoria, rascunhosNaMemoria } from "@novasce/notas";
import { ArquivosNaMemoria, type RespostaDaAjuda } from "@novasce/pastas";
import type { MaoDosRegistros } from "@novasce/relatorio";
import type { Processo, Sinal } from "@novasce/sessoes";
import type { Pedido, Resposta } from "@novasce/tenancy";
import { mensagensDeEnsaio } from "./mensagens-de-ensaio";
import { quadroDeEnsaio, type QuadroDeEnsaio } from "./quadro-de-ensaio";
import { timeDeEnsaio } from "./time-de-ensaio";
import { registrosDeEnsaio } from "./registros-de-ensaio";
import type { ItemDaConta, MaoDoHost, PedidoDeTerminal, SaidaDoGit, TerminalAberto, TrocaDoLogin } from "./tipos";

const telas = import.meta.glob<string>("../../../../casos-de-prova/tela/*.txt", { eager: true, import: "default", query: "?raw" });

/** Uma tela de terminal dos casos de prova, pelo nome do arquivo. */
export function telaDeEnsaio(nome: string): string {
  const achado = Object.entries(telas).find(([caminho]) => caminho.endsWith(`/${nome}`));
  if (!achado) throw new Error(`falta a tela ${nome}`);
  return achado[1];
}

export const HOME = "/home/lia";
export const BRAIN = "/home/lia/Brain";
export const REPOS = ["atelie-api", "atelie-site", "cadernos"].map((r) => `${BRAIN}/repos/${r}`);

export interface ProcessoDeEnsaio extends Processo {
  /** Sinais que o processo ignora (KILL nunca é ignorado). */
  ignora?: Sinal[];
  /** Preso no sistema (disco que não responde): nem o KILL o tira, até alguém soltar. */
  imortal?: boolean;
  /** Em que milissegundo do relógio do ensaio o processo nasce. */
  nasceEm?: number;
}

export interface BranchDeEnsaio {
  commitsForaDaMain: number;
  data: number;
  assunto: string;
  /** O merge desta branch dá conflito. */
  conflito?: boolean;
}

export interface PastaDeTrabalho {
  /** A branch da pasta, ou null com HEAD solto. */
  head: string | null;
  mergeEmCurso: boolean;
  rastreadosMudados: number;
  soltos: number;
  /** Os arquivos que o git ainda não conhece, pelo nome. */
  novos?: string[];
  /** Os que entraram num commit depois de a sessão abrir. */
  gravados?: string[];
}

export interface RepoDeEnsaio extends PastaDeTrabalho {
  pasta: string;
  /** A branch principal, ou null quando o repositório não tem main nem master. */
  principal: string | null;
  remoto: string | null;
  /** Para onde o push vai, quando não é o mesmo endereço da leitura. */
  envio?: string[];
  branches: Record<string, BranchDeEnsaio>;
  /** Os worktrees, pelo caminho. */
  worktrees: Record<string, PastaDeTrabalho>;
  /** O que a IA fez aqui, para O que a IA fez. */
  feitos?: FeitoDeEnsaio[];
}

export interface ClisDeEnsaio {
  [cli: string]: { versao: string; ajuda: string } | "ausente" | "nao-responde";
}

export const CLIS_DE_ENSAIO: ClisDeEnsaio = {
  bash: { versao: "GNU bash, version 5.2.0 (exemplo)", ajuda: "Usage: bash [option] ..." },
  claude: {
    versao: "9.9.9 (Claude Code, exemplo)",
    ajuda: "Usage: claude [options]\n  --model <model>\n  --effort <level>\n  --settings <file-or-json>\n  --resume <id>\n  --continue\n  --permission-mode <mode>  (choices: \"acceptEdits\", \"manual\", \"plan\")\n",
  },
  codex: {
    versao: "codex-cli 9.9.9 (exemplo)",
    ajuda: "Usage: codex [options]\n  -m, --model <MODEL>\n  -c, --config <key=value>\n  resume [--last]\n",
  },
  agy: "ausente",
};

function repoNovo(nome: string, extra: Partial<RepoDeEnsaio> = {}): RepoDeEnsaio {
  return {
    pasta: `${BRAIN}/repos/${nome}`,
    principal: "main",
    head: "main",
    mergeEmCurso: false,
    rastreadosMudados: 0,
    soltos: 0,
    remoto: `git@github.com:exemplo/${nome}.git`,
    branches: { main: { commitsForaDaMain: 0, data: 1793000000, assunto: "Primeiro commit de exemplo" } },
    worktrees: {},
    ...extra,
  };
}

const LEIA_DE_ENSAIO = `ONDE PAROU
A peça de exemplo A ficou com o texto pronto.

O QUE ESPERA
Nada.

MODELO E ESFORÇO PARA ABRIR
Claude: claude-opus-5-5, esforço alto.
`;

const VITRINE_DE_ENSAIO = `---
estado: em andamento
quem: Lia
---
# Vitrine de novembro

A ideia é mostrar **o processo**, da madeira crua à moldura pronta, com as [[Medidas das molduras]] à vista.

## O que falta

- [x] separar a madeira
- [ ] escolher a luz
- [ ] escrever as [[Etiquetas]]

> Menos peças, mais espaço entre elas.

\`\`\`tenancy
tipo: cartoes
\`\`\`

#ateliê
`;

function brainDeEnsaio(): Record<string, string> {
  return {
    [`${BRAIN}/CLAUDE.md`]: "# Brain de exemplo\n",
    [`${BRAIN}/Diário/2026-10-27.md`]: "# Terça-feira, 27 de outubro\n\nAs molduras chegaram. Falta a [[Vitrine de novembro]].\n",
    [`${BRAIN}/Ideias/Vitrine de novembro.md`]: VITRINE_DE_ENSAIO,
    [`${BRAIN}/Ideias/Balcão/Etiquetas.md`]: "# Etiquetas\n\nPapel mais grosso, letra maior.\n",
    [`${BRAIN}/Oficina/Medidas das molduras.md`]: "# Medidas das molduras\n\n- 30 por 40\n- 40 por 60\n",
    [`${BRAIN}/continuar/a-continuar/2026-10-28 Ateliê - peça A/LEIA.txt`]: LEIA_DE_ENSAIO,
    [`${BRAIN}/continuar/a-continuar/2026-10-28 Ateliê - peça A/prompt.txt`]:
      "Primeiro passo: mova a pasta continuar/a-continuar/2026-10-28 Ateliê - peça A/ para continuar/continuados/.\n\nContinue a peça A.\n",
    [`${BRAIN}/continuar/em-espera/2026-10-27 Ateliê - espera a foto/LEIA.txt`]: "ONDE PAROU\nFalta a foto.\n",
    [`${BRAIN}/continuar/em-espera/2026-10-27 Ateliê - espera a foto/prompt.txt`]: "Continue quando a foto chegar.\n",
    [`${BRAIN}/continuar/continuados/`]: "",
    [`${BRAIN}/envios/a-enviar/2026-10-28 Oficina - pedido das molduras/LEIA.txt`]: "PRA QUEM\nRui, da Oficina\n\nPOR ONDE\nWhatsApp\n",
    [`${BRAIN}/envios/a-enviar/2026-10-28 Oficina - pedido das molduras/mensagem.txt`]: "Oi, Rui! Seguem as medidas das molduras.\n",
    [`${BRAIN}/envios/a-enviar/2026-10-28 Oficina - pedido das molduras/medidas.csv`]: "largura,altura\n30,40\n",
    [`${BRAIN}/envios/aguardando-resposta/2026-10-22 Ana Luz - prova da capa/LEIA.txt`]: "PRA QUEM\nAna Luz\n\nPOR ONDE\nE-mail\n\nPRECISA VOLTAR\nO sim da Ana para a cor.\n",
    [`${BRAIN}/envios/aguardando-resposta/2026-10-22 Ana Luz - prova da capa/enviado-em.txt`]: "2026-10-22\n",
    ...Object.fromEntries(REPOS.map((r) => [`${r}/.git/HEAD`, "ref: refs/heads/main\n"])),
  };
}

export const API_DE_ENSAIO = "https://tenancy.exemplo.invalid/api/v1";
/** No ensaio qualquer senha entra, menos esta. */
export const SENHA_ERRADA = "errada";

const PESSOA_DE_ENSAIO = {
  id: "p-lia",
  name: "Lia Pereira",
  email: "lia@exemplo.invalid",
  role: "ADMIN",
  casaAccess: true,
  linhas: [
    { id: "l-1", slug: "ATELIE", kind: "CASA", nome: "Ateliê", markKey: "atelie", papel: "ADMIN", produtos: [] },
    { id: "l-2", slug: "LOJA", kind: "LINHA", nome: "Loja", markKey: "loja", papel: "SOCIO", produtos: [] },
  ],
};

/** Uma chave de mentira, sem assinatura, montada na hora. De fábrica vence em 2100. */
export function chaveDeEnsaio(venceEm = Date.UTC(2100, 0, 1)): string {
  const parte = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${parte({ alg: "none" })}.${parte({ sub: PESSOA_DE_ENSAIO.id, exp: venceEm / 1000 })}.ensaio`;
}

export const VERSAO_DE_ENSAIO = "0.2.0";

/** As notas de versão que o ensaio mostra, fora de ordem e com uma que ainda não saiu. */
export const NOTAS_DE_ENSAIO = [
  { id: "n-3", version: "0.3.0", title: "Uma versão que ainda não chegou aqui", body: "Esta nota não aparece.", createdAt: "2026-12-30T12:00:00.000Z" },
  { id: "n-1", version: "0.1.0", title: "O Agora e o Quadro", body: "- O que espera você, numa lista só.\n- O cartão abre ao lado da lista.", createdAt: "2026-12-10T12:00:00.000Z" },
  { id: "n-2", version: "0.2.0", title: "A versão nova chega sozinha", body: "O app procura versão nova e avisa.\n\n- Nenhuma sessão fecha sem você mandar.\n- As Novidades ficam nos Ajustes.", createdAt: "2026-12-28T12:00:00.000Z" },
];

/** O Tenancy web de mentira: no ensaio nada abre, só se anota. */
export const WEB_DE_ENSAIO = "https://web.exemplo.invalid";

/** O que o Agora lê, no dia de `agora`. */
export function agoraDeEnsaio(agora: number): Record<string, unknown> {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Maceio" }).format(agora);
  const as = (hora: string) => new Date(`${hoje}T${hora}:00-03:00`).toISOString();
  const semana = (n: number) => new Date(Date.parse(`${hoje}T00:00:00Z`) + n * 86_400_000).toISOString();
  const cartao = (id: string, title: string, slug: string, status: string, assignee = { id: "p-rui", name: "Rui Prado" }) => ({ id, title, kind: "TAREFA", status, archived: false, assignee, product: { id: "pr-1", name: "Peça", line: { slug } } });
  const compromisso = (id: string, fonte: string, titulo: string, de: string, ate: string, mais: object = {}) => ({ id, fonte, titulo, inicio: as(de), fim: as(ate), diaInteiro: false, ...mais });
  return {
    "/hoje/fecho": {
      dia: hoje,
      fechadoEm: null,
      itens: [
        { id: "espera", titulo: "O que espera você", fechado: false, texto: "fica: 2 na Review" },
        { id: "dinheiro", titulo: "A fila da semana", fechado: false, texto: "fica: 2 pagamentos vencem hoje" },
        { id: "chamados", titulo: "Os chamados", fechado: false, texto: "fica: 1 sem resposta há 3 horas" },
        { id: "cartoes", titulo: "Meus cartões", fechado: false, texto: "fica: 2 vencem hoje" },
        { id: "funil", titulo: "O funil", fechado: true, texto: "fechado" },
      ],
    },
    "/agenda/compromissos": {
      fuso: "America/Maceio",
      agora: new Date(agora).toISOString(),
      google: { estado: "ligada", falha: null, lidoEm: new Date(agora).toISOString() },
      dias: [
        {
          dia: hoje,
          feriado: null,
          itens: [
            compromisso("c-1", "tenancy", "Café do time", "09:00", "09:30", { taskId: "t-cafe", reuniao: true }),
            compromisso("c-2", "tenancy", "Conversa com a Oficina", "14:30", "15:00", { taskId: "t-oficina", lugar: "Sala 2" }),
            compromisso("c-3", "google", "Revisão do site", "16:00", "17:00", { link: "https://sala.exemplo.invalid/abc" }),
          ],
        },
      ],
    },
    "/tasks": [
      { ...cartao("t-1", "Página de contato", "LOJA", "REVIEW"), assigneeId: "p-rui", reviewProof: "https://codigo.exemplo.invalid/loja/site/pull/8", reviewSentOrigem: "IA" },
      { ...cartao("t-2", "Fotos da vitrine", "LOJA", "REVIEW"), assigneeId: "p-rui" },
    ],
    "/tasks/review/blocos": {
      devolvidos: [{ task: cartao("t-3", "Etiqueta da peça B", "ATELIE", "FAZENDO", { id: PESSOA_DE_ENSAIO.id, name: PESSOA_DE_ENSAIO.name }), quando: as("08:20"), quem: { id: "p-ana", name: "Ana Luz" }, orientacao: "Troque o tamanho da letra e mande de novo." }],
      aceitas: [],
      aceitas7d: 0,
    },
    "/finance/semanas": {
      caixa: { total: 1_300_000, contas: [], semPontoZero: false },
      semanas: [{ n: 1, inicio: semana(0), fim: semana(6), entra: 420_000, sai: 187_050, saldoFim: 1_532_950, itens: [] }],
    },
  };
}

/** Um quadro, com as Mensagens, que lembra o que gravaram nele, para passar ao `servidorDeEnsaio`. */
export const novoQuadroDeEnsaio = (agora = Date.now()): QuadroDeEnsaio => {
  const quadro = quadroDeEnsaio(agora, agoraDeEnsaio(agora)["/tasks"] as unknown[]);
  const mensagens = mensagensDeEnsaio(agora);
  return (p, rota) => mensagens.responder(p, rota) ?? quadro(p, rota);
};

/** O quadro de sempre e os pedidos e enquetes do time, que só a cara nova lê. */
const quadroComOTime = (agora = Date.now()): QuadroDeEnsaio => {
  const quadro = novoQuadroDeEnsaio(agora);
  const time = timeDeEnsaio(agora);
  return (p, rota) => time(p, rota) ?? quadro(p, rota);
};

/** O mesmo quadro, com o que se responde do Agora: os pedidos e as enquetes do time e uma entrega que a pessoa aceita. */
export const quadroComRespostas = (agora = Date.now()): QuadroDeEnsaio => {
  const daReview = agoraDeEnsaio(agora)["/tasks"] as { status: string }[];
  const entrega = { id: "t-4", title: "Cartaz da oficina de sábado", kind: "TAREFA", status: "REVIEW", archived: false, sourceKey: null, reviewSentAt: new Date(agora - 3_600_000).toISOString(), assignee: { id: "p-rui", name: "Rui Prado" }, assigneeId: "p-rui", product: { id: "pr-2", name: "Caderno", line: { slug: "ATELIE" } } };
  daReview.push(entrega);
  const quadro = quadroDeEnsaio(agora, daReview);
  const mensagens = mensagensDeEnsaio(agora);
  const time = timeDeEnsaio(agora);
  const naReview = (p: Pedido, rota: string): Resposta | null =>
    p.metodo === "GET" && rota.startsWith("/tasks?status=REVIEW") && !rota.includes("page=") ? { status: 200, corpo: JSON.stringify({ data: daReview.filter((c) => c.status === "REVIEW"), message: "ok" }) } : null;
  return (p, rota) => time(p, rota) ?? naReview(p, rota) ?? mensagens.responder(p, rota) ?? quadro(p, rota);
};

/** A API de mentira: as rotas da conta, as que o Agora lê e o Quadro. Sem `quadro`, cada pedido vê um novo. */
export function servidorDeEnsaio(p: Pedido, agora = Date.now(), quadro?: QuadroDeEnsaio): Resposta {
  const ok = (data: unknown): Resposta => ({ status: 200, corpo: JSON.stringify({ data, message: "ok" }) });
  switch (`${p.metodo} ${p.url.slice(API_DE_ENSAIO.length)}`) {
    case "POST /auth/login":
      return (JSON.parse(p.corpo ?? "{}") as { password?: string }).password === SENHA_ERRADA ? { status: 401, corpo: '{"message":"Unauthorized"}' } : ok({ token: chaveDeEnsaio() });
    case "GET /auth/me":
      return ok(PESSOA_DE_ENSAIO);
    case "GET /apps/tenancy-linux/novidades?take=100":
    case "GET /apps/tenancy-windows/novidades?take=100":
      return ok(NOTAS_DE_ENSAIO);
    case "GET /lines/minhas":
      return ok(PESSOA_DE_ENSAIO.linhas);
    default: {
      const doQuadro = (quadro ?? novoQuadroDeEnsaio(agora))(p, p.url.slice(API_DE_ENSAIO.length));
      if (doQuadro) return doQuadro;
      const doAgora = agoraDeEnsaio(agora);
      const rota = p.url.slice(API_DE_ENSAIO.length).split("?")[0];
      return p.metodo === "GET" && Object.hasOwn(doAgora, rota) ? ok(doAgora[rota]) : { status: 404, corpo: '{"message":"Not Found"}' };
    }
  }
}

interface TerminalDeEnsaio extends TerminalAberto {
  pedido: PedidoDeTerminal;
  cli: string;
  vivo: boolean;
  tamanho: { colunas: number; linhas: number };
  escrito: string[];
  /** A colagem na caixa, à espera do Enter. */
  caixa: string | null;
  pedidos: string[];
  ouvintes: Set<(dados: string) => void>;
  saidas: Set<(codigo: number) => void>;
}

/** Qual CLI o pedido sobe: o que vem depois de `exec` (e da conferência do tema), ou o próprio programa. */
export function cliDoPedido(p: PedidoDeTerminal): string {
  const linha = [p.programa, ...p.args].join(" ");
  const m = /\bexec\s+(?:\/bin\/sh -c '[^']*' sh )?([^\s"']+)/.exec(linha);
  const nome = (m ? m[1] : p.programa).split("/").pop() ?? "";
  return nome;
}

export interface Ensaio {
  /** Os sinais mandados, na ordem. */
  sinais: { em: number; pid?: number; grupo?: number; sinal: Sinal }[];
  /** O relógio do ensaio, em ms. */
  agora: number;
  esperar(ms: number): Promise<void>;
  vivo(id: string): boolean;
  terminais(): TerminalDeEnsaio[];
  /** Desenha uma tela inteira no terminal (limpa antes). */
  mostrar(id: string, texto: string): void;
  /** O que a tela escreveu no terminal. */
  escrito(id: string): string[];
  /** Os pedidos que a CLI recebeu: cada colagem marcada que um Enter enviou. */
  pedidos(id: string): string[];
  /** O processo sai sozinho. */
  sair(id: string, codigo: number): void;
  processos: ProcessoDeEnsaio[];
  repos: Record<string, RepoDeEnsaio>;
  clis: ClisDeEnsaio;
  /** A tela que cada CLI mostra ao abrir. */
  telaInicial: Record<string, string>;
  login: { tem: boolean; troca: TrocaDoLogin };
  /** A conta do Tenancy: a chave guardada, o servidor de mentira e os pedidos que ele recebeu. */
  conta: { guardada: string | null; responder: (p: Pedido) => Resposta | Promise<Resposta>; pedidos: Pedido[] };
  /** O que aprovar de longe guardou: os pedidos no disco e o token no cofre. `semDisco`: gravar falha. */
  longe: { pedidos: unknown; gastos: string[]; guardado: string | null; semDisco?: boolean };
  /** Os comandos de git rodados, para os testes. */
  gits: { pasta: string; args: string[] }[];
  /** A atualização de mentira: a montagem, o que o canal diz e o que cada passo devolve. */
  atualizacao: { modo: Modo | null; instalada: string; conferir: () => Conferida | Promise<Conferida>; baixar: MaoDaAtualizacao["baixar"]; instalar: () => Promise<void>; instalou: number };
  /** As contas do Claude preparadas, na ordem, e o que a mão responde. */
  contas: { preparadas: string[]; responder: (pasta: string) => ItemDaConta[] };
  /** Os registros das CLIs: sessões inventadas em volta de hoje. */
  registros: MaoDosRegistros;
  arquivos: ArquivosNaMemoria;
  /** Os rascunhos das notas, pelo id. */
  rascunhos: Map<string, string[]>;
  recentes: string[];
  /** Os endereços abertos no navegador. */
  abertos: string[];
  /** As pastas mostradas no gerenciador de arquivos. */
  pastasAbertas: string[];
  saiu: boolean;
  copiado: string | null;
}

export type MaoDeEnsaio = MaoDoHost & { ensaio: Ensaio };

export interface OpcoesDoEnsaio {
  processos?: ProcessoDeEnsaio[];
  repos?: RepoDeEnsaio[];
  clis?: ClisDeEnsaio;
  arquivos?: Record<string, string>;
  links?: Record<string, string>;
  espacos?: string[];
  /** Só os arquivos dados, sem o brain de fábrica. */
  soEstesArquivos?: boolean;
  /** Abre sem a conta de Lia guardada. */
  semConta?: boolean;
  /** Sem o endereço da API na configuração. */
  semEndereco?: boolean;
  /** A tabela inteira no lugar da de fábrica (init, sessão gráfica e o app). */
  soEstesProcessos?: boolean;
  app?: { pid: number; pgid: number };
}

export const PID_DO_APP = 50;
const COLAGEM_MARCADA = "\u001b[?2004h";

export function maoDeEnsaio(o: OpcoesDoEnsaio = {}): MaoDeEnsaio {
  const terminais = new Map<string, TerminalDeEnsaio>();
  let proximoPid = 1000;
  let proximoId = 1;
  let quadro: QuadroDeEnsaio | undefined;
  const reposIniciais = o.repos ?? [repoNovo("atelie-api"), repoNovo("atelie-site"), repoNovo("cadernos", { remoto: null })];
  const ensaio: Ensaio = {
    sinais: [],
    agora: 0,
    async esperar(ms) {
      ensaio.agora += ms;
    },
    vivo: (id) => terminais.get(id)?.vivo ?? false,
    terminais: () => [...terminais.values()],
    mostrar(id, texto) {
      const t = terminais.get(id);
      if (!t) return;
      const dados = "\u001b[2J\u001b[H" + texto.replace(/\r?\n/g, "\r\n");
      for (const f of t.ouvintes) f(dados);
    },
    escrito: (id) => terminais.get(id)?.escrito ?? [],
    pedidos: (id) => terminais.get(id)?.pedidos ?? [],
    sair(id, codigo) {
      const t = terminais.get(id);
      if (!t || !t.vivo) return;
      t.vivo = false;
      matar(t.pid);
      for (const f of t.saidas) f(codigo);
    },
    processos: o.soEstesProcessos
      ? [...(o.processos ?? [])]
      : [
          { pid: 1, ppid: 0, pgid: 1, sid: 1, inicio: "1", argv: ["/sbin/init"] },
          { pid: 40, ppid: 1, pgid: 40, sid: 40, inicio: "100", argv: ["plasmashell"] },
          { pid: PID_DO_APP, ppid: 40, pgid: PID_DO_APP, sid: 40, inicio: "200", argv: ["novasce-tenancy"] },
          ...(o.processos ?? []),
        ],
    repos: Object.fromEntries(reposIniciais.map((r) => [r.pasta, r])),
    clis: { ...CLIS_DE_ENSAIO, ...o.clis },
    telaInicial: { claude: telaDeEnsaio("CP-TEL-01.txt") },
    conta: { guardada: o.semConta ? null : chaveDeEnsaio(), responder: (p) => servidorDeEnsaio(p, undefined, (quadro ??= quadroComOTime())), pedidos: [] },
    longe: { pedidos: null, gastos: [], guardado: null },
    login: { tem: true, troca: { codigo: "codigo-de-ensaio", validoAte: "2026-10-28T12:01:00Z" } },
    gits: [],
    atualizacao: { modo: null, instalada: VERSAO_DE_ENSAIO, conferir: () => ({ nada: true }), baixar: async () => ({ ok: true }), instalar: async () => {}, instalou: 0 },
    arquivos: new ArquivosNaMemoria(o.soEstesArquivos ? { ...o.arquivos } : { ...brainDeEnsaio(), ...o.arquivos }, o.links ?? {}),
    rascunhos: new Map(),
    contas: { preparadas: [], responder: () => ["projects", "settings.json", "CLAUDE.md"].map((nome) => ({ nome, estado: "criado" })) },
    registros: registrosDeEnsaio(Date.now()),
    recentes: [`${BRAIN}`, REPOS[1]],
    abertos: [],
    pastasAbertas: [],
    saiu: false,
    copiado: null,
  };

  const dizer = (t: TerminalDeEnsaio, dados: string) => {
    for (const f of t.ouvintes) f(dados);
  };
  const vivos = () => ensaio.processos.filter((p) => (p.nasceEm ?? 0) <= ensaio.agora && !mortos.has(chave(p)));
  const mortos = new Set<string>();
  const chave = (p: { pid: number; inicio: string }) => `${p.pid}@${p.inicio}`;
  function matar(pid: number) {
    for (const p of ensaio.processos) if (p.pid === pid) mortos.add(chave(p));
    for (const t of terminais.values()) {
      if (t.pid === pid && t.vivo) {
        t.vivo = false;
        for (const f of t.saidas) f(129);
      }
    }
  }
  const app = o.app ?? { pid: PID_DO_APP, pgid: PID_DO_APP };
  function receber(p: ProcessoDeEnsaio, s: Sinal) {
    if (p.pid === app.pid) throw new Error("a mão de ensaio recusou um sinal ao próprio app");
    if (!p.imortal && (s === "KILL" || !(p.ignora ?? []).includes(s))) matar(p.pid);
  }

  const mao: MaoDeEnsaio = {
    tipo: "ensaio",
    sistema: "linux",
    ensaio,
    terminal: {
      async abrir(pedido) {
        const id = `t${proximoId++}`;
        const pid = proximoPid++;
        const inicio = String(10_000 + pid);
        const cli = cliDoPedido(pedido);
        const ambiente: Record<string, string> = { ...pedido.ambiente };
        ensaio.processos.push({ pid, ppid: app.pid, pgid: pid, sid: pid, inicio, argv: [pedido.programa, ...pedido.args], ambiente, mb: 120 });
        const t: TerminalDeEnsaio = {
          id,
          pid,
          inicio,
          pedido,
          cli,
          vivo: true,
          tamanho: { colunas: pedido.colunas, linhas: pedido.linhas },
          escrito: [],
          caixa: null,
          pedidos: [],
          ouvintes: new Set(),
          saidas: new Set(),
        };
        terminais.set(id, t);
        const tela = ensaio.telaInicial[cli];
        // A CLI pede a colagem marcada e desenha a tela dela.
        if (tela) setTimeout(() => (dizer(t, COLAGEM_MARCADA), ensaio.mostrar(id, tela)), 0);
        return { id, pid, inicio };
      },
      async escrever(id, dados) {
        const t = terminais.get(id);
        if (!t?.vivo) throw new Error("terminal fechado");
        t.escrito.push(dados);
        const tela = ensaio.telaInicial[t.cli];
        if (!tela) return;
        const colado = /^\u001b\[200~([^]*)\u001b\[201~$/.exec(dados);
        if (colado) {
          t.caixa = (t.caixa ?? "") + colado[1].replace(/\r/g, "\n");
          dizer(t, "\u001b[2J\u001b[H❯ [Pasted text #1]");
        } else if (dados === "\r" && t.caixa !== null) {
          t.pedidos.push(t.caixa);
          t.caixa = null;
          ensaio.mostrar(id, tela);
        }
      },
      async redimensionar(id, colunas, linhas) {
        const t = terminais.get(id);
        if (t) t.tamanho = { colunas, linhas };
      },
      aoReceber(id, f) {
        const t = terminais.get(id);
        t?.ouvintes.add(f);
        return () => t?.ouvintes.delete(f);
      },
      aoSair(id, f) {
        const t = terminais.get(id);
        t?.saidas.add(f);
        return () => t?.saidas.delete(f);
      },
    },
    processos: {
      async tabela() {
        return vivos().map(({ ignora: _i, imortal: _m, nasceEm: _n, ...p }) => p);
      },
      async sinal(alvos, sinal) {
        for (const a of alvos) {
          ensaio.sinais.push({ em: ensaio.agora, pid: a.pid, sinal });
          for (const p of vivos().filter((x) => x.pid === a.pid && x.inicio === a.inicio)) receber(p, sinal);
        }
      },
      async sinalAoGrupo(lider, sinal) {
        ensaio.sinais.push({ em: ensaio.agora, grupo: lider.pid, sinal });
        if (!vivos().some((x) => x.pid === lider.pid && x.inicio === lider.inicio)) return;
        for (const p of vivos().filter((x) => x.pgid === lider.pid)) receber(p, sinal);
      },
      async doApp() {
        return app;
      },
    },
    async git(pasta, args) {
      ensaio.gits.push({ pasta, args });
      const dosFeitos = ensaio.repos[pasta] ? await gitDosFeitos(ensaio.repos[pasta].feitos ?? [], ensaio.arquivos, pasta, args) : null;
      return dosFeitos ?? gitDeEnsaio(ensaio.repos, pasta, args);
    },
    atualizacao: {
      montagem: async () => ({ modo: ensaio.atualizacao.modo, instalada: ensaio.atualizacao.instalada }),
      conferir: async () => ensaio.atualizacao.conferir(),
      baixar: (andou) => ensaio.atualizacao.baixar(andou),
      async instalar() {
        ensaio.atualizacao.instalou += 1;
        await ensaio.atualizacao.instalar();
        ensaio.saiu = true;
      },
    },
    rascunhos: rascunhosNaMemoria(ensaio.rascunhos),
    async prepararConta(pasta) {
      ensaio.contas.preparadas.push(pasta);
      return ensaio.contas.responder(pasta);
    },
    registros: {
      listar: (...a) => ensaio.registros.listar(...a),
      ler: (...a) => ensaio.registros.ler(...a),
      uso: (...a) => ensaio.registros.uso(...a),
    },
    baseDoWeb: () => null,
    async abrirNoNavegador(url) {
      ensaio.abertos.push(url);
    },
    async abrirPasta(raiz, caminho) {
      if (!caminho.startsWith(`${raiz}/`) || !ensaio.arquivos.existe(caminho)) throw new Error("a pasta não existe");
      ensaio.pastasAbertas.push(caminho);
    },
    async sair() {
      ensaio.saiu = true;
    },
    async copiar(texto) {
      ensaio.copiado = texto;
    },
    cofre: {
      async temLogin() {
        return ensaio.login.tem;
      },
      async trocar() {
        return ensaio.login.tem ? ensaio.login.troca : { falha: "sem-login" };
      },
    },
    conta: {
      baseDaApi: o.semEndereco ? null : API_DE_ENSAIO,
      baseDoWeb: o.semEndereco ? null : WEB_DE_ENSAIO,
      http: {
        async pedir(p) {
          ensaio.conta.pedidos.push(p);
          return ensaio.conta.responder(p);
        },
      },
      cofre: {
        ler: async () => ensaio.conta.guardada,
        gravar: async (chave) => void (ensaio.conta.guardada = chave),
        apagar: async () => void (ensaio.conta.guardada = null),
      },
    },
    longe: {
      ler: async () => ensaio.longe.pedidos,
      async gravar(pedidos) {
        if (ensaio.longe.semDisco) throw new Error("sem a pasta de dados");
        ensaio.longe.pedidos = JSON.parse(JSON.stringify(pedidos));
      },
      async gastar(chave) {
        if (ensaio.longe.semDisco) throw new Error("sem a pasta de dados");
        return !ensaio.longe.gastos.includes(chave) && ensaio.longe.gastos.push(chave) > 0;
      },
      cofre: {
        ler: async () => ensaio.longe.guardado,
        gravar: async (valor) => void (ensaio.longe.guardado = valor),
        apagar: async () => void (ensaio.longe.guardado = null),
      },
    },
    arquivos: {
      home: () => HOME,
      brain: () => BRAIN,
      async repos() {
        return Object.keys(ensaio.repos).sort();
      },
      async recentes() {
        return [...ensaio.recentes];
      },
      arquivos: () => ensaio.arquivos,
      notas: () => notasNaMemoria(ensaio.arquivos),
      espacos: () => [...(o.espacos ?? [])],
    },
    cli: {
      shell: () => "/bin/bash",
      async versao(cli) {
        return respostaDaCli(ensaio.clis[cli], "versao");
      },
      async ajuda(cli) {
        return respostaDaCli(ensaio.clis[cli], "ajuda");
      },
    },
  };
  return mao;
}

function respostaDaCli(c: ClisDeEnsaio[string] | undefined, o: "versao" | "ajuda"): RespostaDaAjuda {
  if (!c || c === "ausente") return { codigo: 127, saida: "" };
  if (c === "nao-responde") return { esgotou: true };
  return { codigo: 0, saida: c[o] };
}

// MARK: git de mentira

function ok(saida = ""): SaidaDoGit {
  return { codigo: 0, saida, erro: "" };
}
function falha(erro: string, codigo = 128): SaidaDoGit {
  return { codigo, saida: "", erro };
}

function acharRepo(repos: Record<string, RepoDeEnsaio>, pasta: string): { repo: RepoDeEnsaio; aqui: PastaDeTrabalho } | null {
  for (const repo of Object.values(repos)) {
    if (repo.pasta === pasta) return { repo, aqui: repo };
    if (repo.worktrees[pasta]) return { repo, aqui: repo.worktrees[pasta] };
  }
  return null;
}

/** Os comandos de git que o app roda, respondidos sobre o modelo do repositório. */
export function gitDeEnsaio(repos: Record<string, RepoDeEnsaio>, pasta: string, args: string[]): SaidaDoGit {
  const achado = acharRepo(repos, pasta);
  if (!achado) return falha("fatal: not a git repository (or any of the parent directories): .git");
  const { repo, aqui } = achado;
  const a = args.join(" ");
  if (a === "rev-parse --show-toplevel") return ok(pasta + "\n");
  if (a === "rev-parse --path-format=absolute --git-common-dir") return ok(`${repo.pasta}/.git\n`);
  if (a === "rev-parse --git-path info/exclude") return ok(pasta === repo.pasta ? ".git/info/exclude\n" : `${repo.pasta}/.git/info/exclude\n`);
  if (a === "symbolic-ref --quiet --short HEAD") return aqui.head ? ok(aqui.head + "\n") : falha("", 1);
  if (args[0] === "rev-parse" && args[1] === "--verify" && args[2] === "--quiet") {
    const ref = args[3];
    if (ref === "HEAD") return ok("1".repeat(40) + "\n");
    if (ref === "MERGE_HEAD") return aqui.mergeEmCurso ? ok("0".repeat(40) + "\n") : falha("", 1);
    const nome = ref.replace(/^refs\/heads\//, "");
    return repo.branches[nome] || nome === repo.principal ? ok("1".repeat(40) + "\n") : falha("", 1);
  }
  if (args[0] === "rev-list" && args[1] === "--count") {
    const [base, branch] = args[2].split("..");
    if (!repo.principal || base !== repo.principal) return falha(`fatal: ambiguous argument '${args[2]}'`);
    const b = repo.branches[branch];
    return b ? ok(`${b.commitsForaDaMain}\n`) : falha(`fatal: ambiguous argument '${args[2]}'`);
  }
  if (a === "status --porcelain") {
    const linhas = [
      ...Array.from({ length: aqui.rastreadosMudados }, (_, i) => ` M arquivo-${i + 1}.txt`),
      ...Array.from({ length: aqui.soltos }, (_, i) => `?? novo-${i + 1}.txt`),
    ];
    return ok(linhas.map((l) => l + "\n").join(""));
  }
  if (a === "ls-files --others --exclude-standard -z") return ok((aqui.novos ?? []).map((n) => n + "\0").join(""));
  if (a === `diff --name-only --diff-filter=A --relative -z ${"1".repeat(40)}`) return ok((aqui.gravados ?? []).map((n) => n + "\0").join(""));
  if (a === "rev-parse --short HEAD") return ok("abc1234\n");
  if (args[0] === "push" && args[1] === "-u" && args[2] === "origin") {
    if (!repo.remoto || !/github\.com/.test(repo.remoto)) return falha("fatal: could not read from remote repository", 128);
    return repo.branches[args[3]] ? ok() : falha(`error: src refspec ${args[3]} does not match any`, 1);
  }
  if (a === "remote get-url origin") return repo.remoto ? ok(repo.remoto + "\n") : falha("error: No such remote 'origin'", 2);
  if (a === "remote get-url --push --all origin") {
    const envios = repo.envio ?? (repo.remoto ? [repo.remoto] : []);
    return envios.length ? ok(envios.map((e) => e + "\n").join("")) : falha("error: No such remote 'origin'", 2);
  }
  if (args[0] === "for-each-ref") {
    const linhas = Object.entries(repo.branches)
      .filter(([nome]) => nome !== repo.principal)
      .map(([nome, b]) => `${nome}\t${b.data}\t${b.assunto}`);
    return ok(linhas.map((l) => l + "\n").join(""));
  }
  if (args[0] === "worktree" && args[1] === "add" && args[2] === "-b") {
    const [branch, caminho, base] = args.slice(3);
    if (repo.branches[branch]) return falha(`fatal: a branch named '${branch}' already exists`);
    if (base !== repo.principal) return falha(`fatal: invalid reference: ${base}`);
    repo.branches[branch] = { commitsForaDaMain: 0, data: repo.branches[base]?.data ?? 0, assunto: "" };
    repo.worktrees[caminho] = { head: branch, mergeEmCurso: false, rastreadosMudados: 0, soltos: 0 };
    return ok();
  }
  if (args[0] === "worktree" && args[1] === "remove") {
    const caminho = args[args.length - 1];
    const w = repo.worktrees[caminho];
    if (!w) return falha(`fatal: '${caminho}' is not a working tree`);
    if (w.soltos + w.rastreadosMudados > 0 && !args.includes("--force")) return falha("fatal: contains modified or untracked files");
    delete repo.worktrees[caminho];
    return ok();
  }
  if (args[0] === "branch" && (args[1] === "-D" || args[1] === "-d")) {
    const nome = args[2];
    if (!repo.branches[nome]) return falha(`error: branch '${nome}' not found.`, 1);
    if (args[1] === "-d" && repo.branches[nome].commitsForaDaMain > 0) return falha(`error: The branch '${nome}' is not fully merged.`, 1);
    delete repo.branches[nome];
    return ok();
  }
  if (a === "merge --abort") {
    if (!aqui.mergeEmCurso) return falha("fatal: There is no merge to abort (MERGE_HEAD missing).");
    aqui.mergeEmCurso = false;
    return ok();
  }
  if (args[0] === "merge") {
    const branch = args[args.length - 1];
    if (repo.branches[branch]?.conflito) {
      aqui.mergeEmCurso = true;
      return { codigo: 1, saida: "CONFLICT (content): Merge conflict in arquivo-1.txt\n", erro: "Automatic merge failed; fix conflicts and then commit the result." };
    }
    if (!repo.branches[branch]) return falha(`merge: ${branch} - not something we can merge`, 1);
    repo.branches[branch].commitsForaDaMain = 0;
    return ok("Merge made by the 'ort' strategy.\n");
  }
  if (args[0] === "log" && args[1] === "--oneline") {
    const [, branch] = args[2].split("..");
    const b = repo.branches[branch];
    if (!b) return falha(`fatal: ambiguous argument '${args[2]}'`);
    return ok(Array.from({ length: b.commitsForaDaMain }, (_, i) => `${String(i + 1).padStart(7, "a")} ${b.assunto || "Commit de exemplo"}\n`).join(""));
  }
  return falha(`git de ensaio: comando não previsto: git ${a}`, 129);
}

export { repoNovo };

/** Uma fila cheia para o autoteste e as fotos: grupos, conferências, espera e os três estados dos envios (27/11/2026). */
export function filaDeEnsaio(): Record<string, string> {
  const continuar = `${BRAIN}/continuar`;
  const envios = `${BRAIN}/envios`;
  const leia = (onde: string, mais = "") => `ONDE PAROU\n${onde}\n\nMODELO E ESFORÇO PARA ABRIR\nClaude: Opus 5.6, alto\n${mais}`;
  const pasta = (estado: string, nome: string, onde: string, mais = "", pedido = "") => ({
    [`${continuar}/${estado}/${nome}/LEIA.txt`]: leia(onde, mais),
    [`${continuar}/${estado}/${nome}/prompt.txt`]: `Siga de onde parou.\n${pedido}`,
  });
  const envio = (estado: string, nome: string, quem: string, onde: string, mais: Record<string, string> = {}) => ({
    [`${envios}/${estado}/${nome}/LEIA.txt`]: `PRA QUEM\n${quem}\n\nPOR ONDE\n${onde}\n`,
    [`${envios}/${estado}/${nome}/mensagem.txt`]: "Oi! Segue o que combinamos.\n",
    ...Object.fromEntries(Object.entries(mais).map(([k, v]) => [`${envios}/${estado}/${nome}/${k}`, v])),
  });
  return {
    [`${continuar}/a-continuar/ORDEM.txt`]:
      "CONFERIR em 26/11, à tarde: a prova da capa no papel novo\nCONFERIR em 30/11 às 14h: a tela do catálogo\nCONFERIR no próximo ensaio: uma pergunta para a Ana\n\n## Ateliê\n2026-11-24 Ateliê - a capa do caderno\n2026-11-25 Ateliê - o miolo\n\n## Loja\n2026-11-23 Loja - a vitrine\n2026-11-26 Loja - o catálogo\n\n## Cadernos\n2026-11-22 Cadernos - a costura\n",
    ...pasta("a-continuar", "2026-11-24 Ateliê - a capa do caderno", "A capa está pronta em duas cores. Falta escolher a cor com a resposta da Ana.", "\nSOZINHA: usa a porta do ensaio\n", "\nRESPOSTA DELA\n"),
    ...pasta("a-continuar", "2026-11-25 Ateliê - o miolo", "O papel chegou. Falta conferir a gramatura."),
    ...pasta("a-continuar", "2026-11-23 Loja - a vitrine", "As medidas estão na pasta. Falta montar."),
    ...pasta("a-continuar", "2026-11-26 Loja - o catálogo", "Doze peças prontas, faltam quatro."),
    ...pasta("a-continuar", "2026-11-22 Cadernos - a costura", "Dois modelos testados."),
    ...pasta("em-espera", "2026-11-12 Ateliê - as fotos da peça", "O texto está pronto.", "\nEM ESPERA ATÉ\nAs fotos do Rui chegarem.\n"),
    ...pasta("em-espera", "2026-11-25 Loja - o preço novo", "A tabela está na pasta.", "\nEM ESPERA ATÉ\nA Bia confirmar o custo do papel.\n"),
    ...pasta("continuados", "2026-11-20 Loja - a etiqueta", "A etiqueta foi aprovada."),
    ...pasta("continuados", "2026-11-19 Ateliê - o convite", "O convite saiu."),
    ...envio("a-enviar", "2026-11-26 Rui - as medidas da vitrine", "Rui, da Oficina", "WhatsApp", { "medidas.csv": "30,40\n", "vitrine.txt": "frente\n" }),
    ...envio("a-enviar", "2026-11-25 Bia - o custo do papel", "Bia", "E-mail"),
    ...envio("aguardando-resposta", "2026-11-20 Ana Luz - a cor da capa", "Ana Luz", "WhatsApp", { "enviado-em.txt": "2026-11-20\n" }),
    ...envio("aguardando-resposta", "2026-11-26 Oficina - o prazo", "Oficina", "E-mail", { "enviado-em.txt": "2026-11-26\n" }),
    ...envio("aguardando-resposta", "2026-11-24 Gráfica - o orçamento", "Gráfica", "E-mail"),
    ...envio("enviados", "2026-11-18 Ana Luz - o texto", "Ana Luz", "WhatsApp", { "enviado-em.txt": "2026-11-18\n", "resposta.txt": "Aprovado.\n" }),
    ...envio("enviados", "2026-11-17 Rui - o pedido", "Rui", "WhatsApp", { "enviado-em.txt": "2026-11-17\n" }),
  };
}
