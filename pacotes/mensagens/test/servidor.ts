// Uma conta de verdade sobre o servidor de mentira, com o relógio parado e as respostas que o teste trocar.
import { Conta, type Pedido, type Pessoa, type Resposta } from "@novasce/tenancy";
import { Mensagens, type DiscoDosRascunhos } from "../src";
import { ServidorDasMensagens, type ConversaDeEnsaio } from "../src/ensaio";

export const AGORA = Date.parse("2026-12-30T09:00:00-03:00");
export const BASE = "https://tenancy.exemplo.invalid/api/v1";
export const REDE: Resposta = { falhaDeRede: "caiu" };
export const LIA = { id: "p-lia", name: "Lia Pereira" };
export const RUI = { id: "p-rui", name: "Rui Prado" };
export const T = (min: number): string => `2026-12-30T11:0${min}:00.000Z`;
export const CONVERSAS: ConversaDeEnsaio[] = [
  { id: "c", kind: "LINHA", nome: "Loja" },
  { id: "d", kind: "DIRETA", nome: "Rui Prado" },
  { id: "x", kind: "CLIENTE", nome: "Padaria Exemplo" },
];

const parte = (o: object) => {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const bits = [...JSON.stringify(o)].map((c) => c.charCodeAt(0).toString(2).padStart(8, "0")).join("");
  return (bits.match(/.{1,6}/g) ?? []).map((b) => abc[parseInt(b.padEnd(6, "0"), 2)]).join("");
};

export function discoNaMemoria(linhas: string[] = []): DiscoDosRascunhos & { linhas: string[]; recusa: boolean; gravou: number } {
  const d = {
    linhas,
    recusa: false,
    gravou: 0,
    ler: async () => (d.recusa ? Promise.reject(new Error("sem disco")) : [...d.linhas]),
    async gravar(l: string[]) {
      if (d.recusa) throw new Error("sem espaço");
      d.gravou++;
      d.linhas = [...l];
    },
  };
  return d;
}

let aberturas = 0;
export type Troca = Resposta | ((p: Pedido, servir: () => Resposta) => Resposta | Promise<Resposta>);

export async function cena(o: { disco?: ReturnType<typeof discoNaMemoria>; servidor?: ServidorDasMensagens; quem?: { id: string; name: string } } = {}) {
  let relogio = AGORA;
  const quem = o.quem ?? LIA;
  const servidor = o.servidor ?? new ServidorDasMensagens(CONVERSAS.map((x) => ({ ...x })), quem, () => relogio);
  const disco = o.disco ?? discoNaMemoria();
  const pedidos: (Pedido & { rota: string })[] = [];
  const trocas: Record<string, Troca> = {};
  const conta = new Conta(
    {
      baseDaApi: BASE,
      http: {
        pedir: async (p) => {
          const inteira = p.url.slice(BASE.length);
          const rota = inteira.split("?")[0];
          if (rota === "/auth/me") return { status: 200, corpo: JSON.stringify({ data: { ...quem, email: "lia@exemplo.invalid", casaAccess: true, linhas: [{ slug: "LOJA", kind: "CASA", nome: "Loja", papel: "DEV" }] } }) };
          pedidos.push({ ...p, rota });
          const servir = () => servidor.responder(p, inteira) ?? { status: 404, corpo: "{}" };
          const t = trocas[`${p.metodo} ${rota}`] ?? trocas["*"];
          return typeof t === "function" ? t(p, servir) : (t ?? servir());
        },
      },
      cofre: { ler: async () => `${parte({ alg: "none" })}.${parte({ sub: quem.id, exp: AGORA / 1000 + 36_000 })}.x`, gravar: async () => {}, apagar: async () => {} },
    },
    () => relogio,
  );
  await conta.abrir();
  // Cada abertura do app sorteia as suas chaves: as de uma nunca são as de outra.
  const abertura = o.servidor ? `volta-${++aberturas}` : "chave";
  let nomes = 0;
  const m = new Mensagens((metodo, rota, corpo) => conta.pedir(metodo, rota, corpo), disco, { agora: () => relogio, nomeNovo: () => `${abertura}-${++nomes}`, esperar: async () => {} });
  const eu = conta.ver().eu as Pessoa;
  await m.quem(eu);
  return {
    conta, m, eu, servidor, disco, pedidos, trocas,
    passar: (ms: number) => (relogio += ms),
    corpos: (rota: string) => pedidos.filter((p) => p.metodo === "POST" && p.rota.endsWith(rota)).map((p) => JSON.parse(p.corpo!)),
    abrir: async (id = "c") => (await m.lerLista(), await m.abrir(id)),
    textos: (id = "c") => m.ver().paginas[id]?.valor?.mensagens.map((x) => x.texto),
  };
}

/** Uma resposta que só chega quando o teste solta. */
export function presa() {
  let soltar: (r: Resposta) => void = () => {};
  const espera = new Promise<Resposta>((f) => (soltar = f));
  return { espera, soltar };
}
export async function voltas(): Promise<void> {
  for (let i = 0; i < 60; i++) await Promise.resolve();
}
