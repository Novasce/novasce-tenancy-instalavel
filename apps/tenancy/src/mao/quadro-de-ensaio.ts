// O quadro de mentira: 252 cartões fictícios que o ensaio filtra, pagina, move e comenta
// na memória, com as mesmas respostas da API.
import { TODAS, type Pedido, type Resposta } from "@novasce/tenancy";

interface CartaoDeEnsaio {
  id: string;
  title: string;
  description: string | null;
  kind: string;
  status: string;
  priority: string;
  archived: boolean;
  assigneeId: string | null;
  assignee: { id: string; name: string } | null;
  labels: string[];
  dueAt: string | null;
  startsAt: string | null;
  product: { id: string; name: string; line: { slug: string } } | null;
  customer: { id: string; name: string } | null;
  visibleToUserIds: string[];
  reviewProof: string | null;
  reviewSentOrigem: string | null;
  repeteId: string | null;
  /** O fato do sistema de que o cartão nasceu; null em quem nasceu à mão. */
  sourceKey: string | null;
  _count: { attachments: number };
}

const LIA = { id: "p-lia", name: "Lia Pereira" };
const RUI = { id: "p-rui", name: "Rui Prado" };
const ANA = { id: "p-ana", name: "Ana Luz" };
const PRODUTOS = [
  { id: "pr-1", name: "Vitrine", line: { slug: "LOJA" } },
  { id: "pr-2", name: "Caderno", line: { slug: "ATELIE" } },
  { id: "pr-3", name: "Oficina aberta", line: { slug: "ATELIE" } },
];
const CLIENTES = [
  { id: "cl-1", name: "Padaria Exemplo" },
  { id: "cl-2", name: "Livraria Modelo" },
];
const TITULOS = [
  "Trocar a foto de abertura da vitrine",
  "O caderno abre na última página lida",
  "Botão de pagar some em tela estreita",
  "Texto do convite para a oficina de sábado",
  "Conferir o estoque de papel antes de aceitar o pedido grande da livraria, com a lista de tamanhos, cores e gramaturas",
  "Etiqueta da peça sai sem o preço",
  "Lista de espera avisa quando abre vaga",
  "Página de contato com o horário novo",
];
const DESCRICAO = `Quem chega pela rua vê primeiro a foto de abertura, e a de hoje ainda é a da estação passada.

- [x] Escolher três fotos novas
- [x] Pedir a autorização de quem aparece
- [ ] Trocar a foto na vitrine
  - [ ] Conferir em tela estreita
- [ ] Avisar o balcão

Fica pronto quando a foto nova aparece na vitrine e no cartaz da porta.`;

export type QuadroDeEnsaio = (p: Pedido, rota: string) => Resposta | null;

const ok = (data: unknown, mais: object = {}): Resposta => ({ status: 200, corpo: JSON.stringify({ data, ...mais, message: "ok" }) });

/** O que está aberto na Review vem de fora: é o mesmo que o Agora mostra. */
export function quadroDeEnsaio(agora: number, daReview: unknown[]): QuadroDeEnsaio {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Maceio" }).format(agora);
  const dia = (n: number) => new Date(Date.parse(`${hoje}T12:00:00Z`) + n * 86_400_000).toISOString();
  const antes = (min: number) => new Date(agora - min * 60_000).toISOString();
  const cartoes = Array.from({ length: 252 }, (_, i): CartaoDeEnsaio => {
    const dono = [LIA, RUI, ANA, null][i % 4];
    const kind = ["TAREFA", "FEATURE", "BUG", "CONTEUDO", "TAREFA", "BUG", "FEATURE", i % 24 === 7 ? "TICKET" : "MARKETING"][i % 8];
    return {
      id: `q-${i + 1}`,
      title: TITULOS[i % TITULOS.length] + (i < TITULOS.length ? "" : `, parte ${Math.floor(i / TITULOS.length) + 1}`),
      description: i % 5 === 4 ? null : DESCRICAO,
      kind,
      status: i % 9 === 8 ? "REVIEW" : i % 3 === 1 ? "BACKLOG" : "FAZENDO",
      priority: ["NORMAL", "ALTA", "NORMAL", "BAIXA", "URGENTE"][i % 5],
      archived: false,
      assigneeId: dono?.id ?? null,
      assignee: dono,
      labels: [["vitrine"], [], ["papel", "loja", "sábado"], ["loja"]][i % 4],
      dueAt: i > 200 ? null : dia(Math.floor(i / 3) - 2),
      startsAt: null,
      product: i % 7 === 6 ? null : PRODUTOS[i % 3],
      customer: i % 6 === 2 ? CLIENTES[i % 2] : null,
      visibleToUserIds: i % 20 === 5 ? [LIA.id] : [],
      reviewProof: i % 18 === 8 ? "https://codigo.exemplo.invalid/atelie/vitrine/pull/8" : null,
      reviewSentOrigem: null,
      repeteId: i % 10 === 3 ? `s-${i}` : null,
      sourceKey: i % 12 === 8 ? `invoice_overdue:${i}` : null,
      _count: { attachments: 0 },
    };
  });
  const fora = daReview as CartaoDeEnsaio[];
  const comentario = (id: string, content: string, user: typeof LIA | null, min: number, mais: object = {}) => ({ id, content, visibility: "INTERNAL", userId: user?.id ?? null, user, origem: "PESSOA", createdAt: antes(min), ...mais });
  const fios = new Map<string, ReturnType<typeof comentario>[]>();
  const fio = (id: string) => {
    if (!fios.has(id)) {
      fios.set(id, [
        comentario(`${id}-c1`, "Separei doze fotos na pasta da vitrine.", ANA, 4000),
        comentario(`${id}-c2`, "Fiquei entre a da janela e a da mesa.", RUI, 2900),
        comentario(`${id}-c3`, "A da janela mostra melhor a cor do papel.", LIA, 1500),
        comentario(`${id}-c4`, "A autorização chegou e está anexada no cartão.", RUI, 300, { origem: "IA" }),
        comentario(`${id}-c5`, "Podem trocar. Só falta avisar o balcão.", ANA, 45),
      ]);
    }
    return fios.get(id)!;
  };
  const passos = new Map<string, object[]>();
  const historico = (c: CartaoDeEnsaio) => {
    if (!passos.has(c.id)) {
      passos.set(c.id, [
        { id: `${c.id}-m1`, de: null, para: "BACKLOG", quando: antes(6000), origem: "PESSOA", quem: ANA },
        ...(c.status === "BACKLOG" ? [] : [{ id: `${c.id}-m2`, de: "BACKLOG", para: "FAZENDO", quando: antes(3000), origem: "IA", quem: RUI }]),
        ...(c.status === "REVIEW" ? [{ id: `${c.id}-m3`, de: "FAZENDO", para: "REVIEW", quando: antes(200), origem: "PESSOA", quem: RUI }] : []),
      ]);
    }
    return passos.get(c.id)!;
  };
  const vistas = {
    prontas: [
      { chave: "tudo", nome: "Tudo", filtros: {} },
      { chave: "meus", nome: "Meus cartões", filtros: { pessoa: "eu" } },
      { chave: "atrasados", nome: "Atrasados", filtros: { prazo: "atrasados" } },
      { chave: "sem-responsavel", nome: "Sem responsável", filtros: { pessoa: "ninguem" } },
    ],
    guardadas: [{ id: "v-1", nome: "Bugs da oficina", filtros: { tipo: "BUG", produto: "pr-3" } }],
    abreSempre: null,
  };

  function lista(q: Record<string, string>, linha: string | undefined): Resposta {
    const diaDe = (c: CartaoDeEnsaio) => c.dueAt?.slice(0, 10) ?? "9999";
    const semana = dia(7).slice(0, 10);
    const passa = (c: CartaoDeEnsaio) =>
      q.status.split(",").includes(c.status) &&
      (!linha || linha === TODAS || (c.product?.line.slug ?? "ATELIE") === linha) &&
      (!q.assigneeId || (q.assigneeId === "none" ? !c.assigneeId : c.assigneeId === q.assigneeId)) &&
      (!q.productId || c.product?.id === q.productId) &&
      (!q.customerId || c.customer?.id === q.customerId) &&
      (!q.kind || c.kind === q.kind) &&
      c.kind !== q.kindNot &&
      (!q.label || c.labels.includes(q.label)) &&
      (!q.repete || !!c.repeteId) &&
      (!q.prazo || { atrasados: diaDe(c) < hoje, hoje: diaDe(c) === hoje, semana: diaDe(c) >= hoje && diaDe(c) <= semana, sem: !c.dueAt }[q.prazo]) &&
      (!q.search || `${c.title} ${c.description ?? ""} ${c.customer?.name ?? ""}`.toLowerCase().includes(q.search.toLowerCase()));
    const todos = cartoes.filter(passa).sort((a, b) => (diaDe(a) < diaDe(b) ? -1 : diaDe(a) > diaDe(b) ? 1 : 0));
    const [page, pageSize] = [Number(q.page), Number(q.pageSize)];
    return ok(todos.slice((page - 1) * pageSize, page * pageSize), { total: todos.length, page, pageSize });
  }

  return (p, rota) => {
    const [caminho, query = ""] = rota.split("?");
    const q = Object.fromEntries(new URLSearchParams(query));
    const gravado = () => JSON.parse(p.corpo ?? "{}") as Record<string, string>;
    if (p.metodo === "GET") {
      if (caminho === "/tasks" && q.page) return lista(q, p.cabecalhos["X-Linha"]);
      if (caminho === "/task-views") return ok(vistas);
      if (caminho === "/tasks/team") return ok([LIA, RUI, ANA].map((x) => ({ ...x, role: "DEV" })));
      if (caminho === "/products") return ok(PRODUTOS);
    }
    const [, id, resto] = /^\/tasks\/([^/]+)(?:\/(status|comments|movimentos))?$/.exec(caminho) ?? [];
    const c = [...cartoes, ...fora].find((x) => x.id === id);
    if (!c) return null;
    switch (`${p.metodo} ${resto ?? ""}`) {
      case "GET ":
        return ok(c);
      case "GET movimentos":
        return ok(historico(c));
      case "GET comments": {
        const todos = fio(c.id);
        const ate = q.antesDe ? todos.findIndex((x) => x.id === q.antesDe) : todos.length;
        const de = Math.max(0, ate - Number(q.ultimos ?? 100));
        return ok(todos.slice(de, ate), { total: todos.length, anteriores: de });
      }
      case "PATCH status": {
        const para = gravado().status;
        historico(c).push({ id: `${c.id}-m${historico(c).length + 1}`, de: c.status, para, quando: antes(0), origem: "PESSOA", quem: LIA });
        c.status = para;
        return ok(c);
      }
      case "POST comments":
        fio(c.id).push(comentario(`${c.id}-c${fio(c.id).length + 1}`, gravado().content, LIA, 0));
        return ok(fio(c.id).at(-1));
      default:
        return null;
    }
  };
}
