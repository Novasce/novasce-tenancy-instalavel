// O servidor falso do Quadro: uma conta de verdade por cima, para o X-Linha e as sessões valerem.
import { Conta, type Pedido, type Pessoa, type Resposta } from "@novasce/tenancy";
import { CartoesAbertos, LeituraDoQuadro } from "../src";

export const AGORA = Date.parse("2026-11-12T09:00:00-03:00");
export const BASE = "https://tenancy.exemplo.invalid/api/v1";
export const LINHAS = [
  { slug: "ATELIE", kind: "CASA", nome: "Ateliê", papel: "ADMIN" },
  { slug: "LOJA", kind: "LINHA", nome: "Loja", papel: "DEV" },
  { slug: "OFICINA", kind: "LINHA", nome: "Oficina", papel: "SOCIO" },
];
export const ok = (data: unknown, mais: object = {}): Resposta => ({ status: 200, corpo: JSON.stringify({ data, ...mais, message: "ok" }) });
export const REDE: Resposta = { falhaDeRede: "caiu" };

const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function b64(o: unknown): string {
  const s = JSON.stringify(o);
  let saida = "";
  for (let i = 0; i < s.length; i += 3) {
    const n = (s.charCodeAt(i) << 16) | ((s.charCodeAt(i + 1) || 0) << 8) | (s.charCodeAt(i + 2) || 0);
    saida += ABC[n >> 18] + ABC[(n >> 12) & 63] + (i + 1 < s.length ? ABC[(n >> 6) & 63] : "") + (i + 2 < s.length ? ABC[n & 63] : "");
  }
  return saida;
}

export function cartao(id: string, mais: object = {}) {
  return { id, title: `Peça ${id}`, kind: "TAREFA", status: "BACKLOG", archived: false, assigneeId: "p-rui", assignee: { id: "p-rui", name: "Rui Prado" }, labels: [], product: { id: "pr-1", name: "Vitrine", line: { slug: "LOJA" } }, _count: { attachments: 0 }, ...mais };
}

export type Responder = (p: Pedido, q: Record<string, string>) => Resposta | Promise<Resposta>;

export async function cena(rotas: Record<string, Responder>, eu: object = {}) {
  const pedidos: (Pedido & { rota: string })[] = [];
  let relogio = AGORA;
  const respostas = { ...rotas };
  const conta = new Conta(
    {
      baseDaApi: BASE,
      http: {
        pedir: async (p) => {
          const [caminho, query = ""] = p.url.slice(BASE.length).split("?");
          if (caminho === "/auth/me") return ok({ id: "p-lia", name: "Lia Pereira", email: "lia@exemplo.invalid", casaAccess: true, linhas: LINHAS, ...eu });
          pedidos.push({ ...p, rota: caminho });
          const q = Object.fromEntries(query.split("&").filter(Boolean).map((x) => x.split("=").map(decodeURIComponent)));
          return respostas[`${p.metodo} ${caminho}`]?.(p, q) ?? { status: 404, corpo: "{}" };
        },
      },
      cofre: { ler: async () => `${b64({ alg: "none" })}.${b64({ sub: "p-lia", exp: AGORA / 1000 + 36_000 })}.x`, gravar: async () => {}, apagar: async () => {} },
    },
    () => relogio,
  );
  await conta.abrir();
  const leitura = new LeituraDoQuadro((rota, linha) => conta.pedir("GET", rota, undefined, linha), () => relogio);
  const mudou: number[] = [];
  const abertos = new CartoesAbertos((m, r, c, l) => conta.pedir(m, r, c, l), () => relogio, () => void mudou.push(relogio));
  return { conta, eu: conta.ver().eu as Pessoa, leitura, abertos, pedidos, respostas, mudou, passar: (ms: number) => (relogio += ms), gravacoes: () => pedidos.filter((p) => p.metodo !== "GET") };
}

/** Uma resposta que só chega quando o teste solta. */
export function presa() {
  let soltar: (r: Resposta) => void = () => {};
  const espera = new Promise<Resposta>((f) => (soltar = f));
  return { espera, soltar };
}

/** Deixa andar o que já pode andar. */
export async function voltas(): Promise<void> {
  for (let i = 0; i < 30; i++) await Promise.resolve();
}
