// O recorte do Quadro: as chaves que o Tenancy web guarda numa vista e põe na URL.
// Vazio não entra: é o que a API aceita e o que a comparação usa.

export const PRAZOS = ["atrasados", "hoje", "semana", "sem"] as const;
export type Prazo = (typeof PRAZOS)[number];
export const ROTULO_DO_PRAZO: Record<Prazo, string> = { atrasados: "Atrasados", hoje: "Vence hoje", semana: "Até 7 dias", sem: "Sem prazo" };

export interface Recorte {
  /** O id da pessoa, `eu` ou `ninguem`. */
  pessoa?: string;
  tipo?: string;
  produto?: string;
  cliente?: string;
  etiqueta?: string;
  prazo?: Prazo;
  /** AAAA-MM-DD. A tela não oferece, mas a vista guardada no web pode trazer. */
  prazoAte?: string;
  repete?: true;
  chamados?: true;
  busca?: string;
}

export const BUSCA_MAX = 120;
export const POR_PAGINA = 50;
/** A lista mostra só o que está aberto, como a do web. */
export const ESTADOS_ABERTOS = "BACKLOG,FAZENDO,REVIEW";

const TEXTOS = ["pessoa", "tipo", "produto", "cliente", "etiqueta", "prazoAte", "busca"] as const;

/** Lê e limpa um recorte: sem vazio, a etiqueta sem "#", a busca aparada, os booleanos só quando ligados. */
export function limpo(bruto: unknown): Recorte {
  const b = bruto && typeof bruto === "object" && !Array.isArray(bruto) ? (bruto as Record<string, unknown>) : {};
  const r: Recorte = {};
  for (const c of TEXTOS) {
    const v = b[c];
    if (typeof v !== "string") continue;
    let t = v.trim();
    if (c === "etiqueta") t = t.replace(/^#+/, "").trim();
    if (c === "busca") t = [...t].slice(0, BUSCA_MAX).join("").trim();
    if (t) r[c] = t;
  }
  if ((PRAZOS as readonly unknown[]).includes(b.prazo)) r.prazo = b.prazo as Prazo;
  if (b.repete === true) r.repete = true;
  if (b.chamados === true) r.chamados = true;
  return r;
}

/** Uma forma só de escrever o recorte: a ordem das chaves não conta. */
export function chaveDoRecorte(r: Recorte): string {
  return JSON.stringify(Object.entries(limpo(r)).sort(([a], [b]) => (a < b ? -1 : 1)));
}

export const bate = (a: Recorte, b: Recorte): boolean => chaveDoRecorte(a) === chaveDoRecorte(b);
export const semFiltro = (r: Recorte): boolean => bate(r, {});

/** Os chamados ficam fora por padrão: a bola é do cliente. O botão ou o tipo Chamado os trazem. */
export const chamadosAMostra = (r: Recorte): boolean => r.chamados === true || r.tipo === "TICKET";

/** A rota da lista, com o recorte e a página no servidor. `hoje` é o dia de quem olha (AAAA-MM-DD). */
export function rotaDaLista(recorte: Recorte, euId: string, hoje: string, pagina: number): string {
  const r = limpo(recorte);
  const q: [string, string][] = [];
  if (r.pessoa) q.push(["assigneeId", r.pessoa === "ninguem" ? "none" : r.pessoa === "eu" ? euId : r.pessoa]);
  if (r.produto) q.push(["productId", r.produto]);
  if (r.tipo) q.push(["kind", r.tipo]);
  if (r.etiqueta) q.push(["label", r.etiqueta]);
  if (!chamadosAMostra(r)) q.push(["kindNot", "TICKET"]);
  if (r.cliente) q.push(["customerId", r.cliente]);
  if (r.prazo) q.push(["prazo", r.prazo], ["hoje", hoje]);
  if (r.prazoAte) q.push(["prazoAte", r.prazoAte]);
  if (r.repete) q.push(["repete", "1"]);
  if (r.busca) q.push(["search", r.busca]);
  q.push(["page", String(Math.max(1, pagina))], ["pageSize", String(POR_PAGINA)], ["origem", "1"], ["status", ESTADOS_ABERTOS], ["sort", "prazo"], ["dir", "asc"]);
  return `/tasks?${q.map(([c, v]) => `${c}=${encodeURIComponent(v)}`).join("&")}`;
}
