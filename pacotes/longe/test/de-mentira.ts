// Um Tenancy de mentira que fala o contrato, e um computador de mentira com a fila e o disco dele.
import { PedidosDeLonge, ROTA_DOS_PEDIDOS, type Estado, type Lido, type Lugar, type Registro, type Resposta } from "../src";

export const INICIO = Date.parse("2027-01-02T12:00:00Z");
export const LIA = "pessoa-lia";
/** Deixa andar o que está em segundo plano, sem relógio. */
export async function passo(): Promise<void> {
  for (let i = 0; i < 50; i++) await Promise.resolve();
}

const uuid = (n: number, grupo: string) => `${String(n).padStart(8, "0")}-0000-4000-${grupo}-000000000000`;

export interface NaApi {
  id: string;
  estado: Estado;
  corpo: Record<string, unknown>;
}

export function mundo() {
  const m = {
    agora: INICIO,
    quem: LIA as string | null,
    /** item → o texto do pedido. */
    fila: new Map<string, string>(),
    filaQuebrada: false,
    pode: true,
    disco: null as Registro<string>[] | null,
    discoFalha: false,
    api: [] as NaApi[],
    chamadas: [] as string[],
    corpos: [] as unknown[],
    /** Troca a resposta da próxima chamada que bater com o começo. */
    troca: [] as { comeco: string; r: Resposta; grava?: boolean }[],
    semRede: false,
    abertas: [] as string[],
    abre: async (): Promise<boolean> => true,
    fins: [] as string[],
    /** Corre antes de cada resposta da API. */
    antes: async (_: string): Promise<void> => {},
    esperar: (_: number): Promise<void> => new Promise(() => {}),
  };
  let n = 0;
  const veio = (status: number, corpo: unknown): Resposta => ({ tipo: "veio", status, corpo: JSON.stringify(corpo) });
  const visto = (p: NaApi) => ({ id: p.id, chave: p.corpo.chave, estado: p.estado, venceEm: new Date(m.agora + 60_000).toISOString(), decididoEm: null, abertoEm: null });
  const responder = (metodo: string, rota: string, corpo: unknown): Resposta => {
    if (rota === ROTA_DOS_PEDIDOS && metodo === "GET") return veio(200, { data: { pedidos: m.api.map(visto), lidoEm: new Date(m.agora).toISOString() } });
    if (rota === ROTA_DOS_PEDIDOS) {
      const c = corpo as Record<string, unknown>;
      let p = m.api.find((x) => x.corpo.chave === c.chave);
      if (!p) m.api.push((p = { id: uuid(m.api.length + 1, "8000"), estado: "ESPERANDO", corpo: c }));
      return veio(200, { data: visto(p) });
    }
    const [, , , , id, acao] = rota.split("/");
    const p = m.api.find((x) => x.id === id);
    if (!p) return veio(404, {});
    const resolvido = () => veio(409, { code: "SESSAO_PEDIDA_JA_RESOLVIDA", estado: p.estado });
    if (acao === "abrir") {
      if (p.estado !== "APROVADO") return resolvido();
      p.estado = "ABERTO";
    } else {
      if (p.estado !== "APROVADO" && p.estado !== "ESPERANDO") return resolvido();
      p.estado = "RECUSADO";
    }
    return veio(200, { data: visto(p) });
  };
  const ler = (l: Lugar): Lido<string> | null => {
    const texto = m.fila.get(l.item);
    if (texto === undefined) return null;
    return { impressao: `i:${texto}`, pode: m.pode, corpo: { titulo: l.item, porque: "porque sim", modelo: "Claude", modo: "SUPERVISIONADO" }, abrir: `como ${l.item}` };
  };
  const ligar = (guardados: unknown = m.disco) =>
    new PedidosDeLonge<string>(
      {
        quem: () => m.quem,
        async pedir(metodo, rota, corpo) {
          const chamada = `${metodo} ${rota.replace(ROTA_DOS_PEDIDOS, "").replace(/[0-9a-f-]{36}/, "ID") || "/"}`;
          m.chamadas.push(chamada);
          m.corpos.push(corpo);
          if (m.semRede) return { tipo: "rede" };
          await m.antes(chamada);
          const i = m.troca.findIndex((t) => chamada.startsWith(t.comeco));
          if (i < 0) return responder(metodo, rota, corpo);
          const [t] = m.troca.splice(i, 1);
          // A API gravou, e foi a resposta que se perdeu.
          if (t.grava) responder(metodo, rota, corpo);
          return t.r;
        },
        async guardar(r) {
          if (m.discoFalha) throw new Error("disco cheio");
          m.disco = JSON.parse(JSON.stringify(r));
        },
        fila: async () => (m.filaQuebrada ? null : [...m.fila.keys()].map((item) => ({ raiz: "/brain", item }))),
        ler: async (l) => ler(l),
        async abrir(r) {
          m.abertas.push(r.item);
          const ok = await m.abre();
          if (ok) m.fila.delete(r.item);
          return ok;
        },
        novaChave: () => uuid(++n, "9000"),
        agora: () => m.agora,
        esperar: (ms) => m.esperar(ms),
        acabou: (r) => void m.fins.push(`${r.item}: ${r.fim}`),
      },
      guardados,
    );
  /** Uma volta do relógio. */
  const volta = async (l: PedidosDeLonge<string>, vezes = 1) => {
    for (let i = 0; i < vezes; i++) {
      m.agora += 15_000;
      await l.olhar();
      await passo();
    }
  };
  /** Liga com a fila vazia, e faz nascer um pedido que já foi ao Tenancy. */
  const comUm = async (item = "a") => {
    const l = ligar();
    await volta(l);
    m.fila.set(item, "faça");
    await volta(l, 2);
    return l;
  };
  return Object.assign(m, { ligar, volta, comUm, veio, clicar: (l: PedidosDeLonge<string>, item = "a") => l.daqui(item, async () => (m.abertas.push(`${item} daqui`), m.fila.delete(item), "abriu")) });
}
