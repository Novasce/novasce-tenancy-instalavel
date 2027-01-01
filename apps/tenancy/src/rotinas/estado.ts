// As rotinas deste computador: a lista guardada, o relógio e a sessão que cada uma abre.
// Nenhuma nasce ligada; o relógio só olha as que a pessoa ligou, e só com o app aberto.
import { faltaPara, horaCurta, horaDeRodar, lerRotinas, type Rotina } from "@novasce/rotinas";
import { viva, type Bancada } from "../bancada/bancada";
import type { Entrega } from "../bancada/entrega";
import { NOME_DA_IA } from "../bancada/modelo";
import { agoraAqui, diaCurto, motivoDe } from "../pastas/comum";

export const OLHAR_AS_ROTINAS_MS = 20_000;
const CHAVE = "tenancy.rotinas";

/** Onde a lista mora: a janela local no app, a memória nos testes e no autoteste. */
export interface GuardaDasRotinas {
  ler(): string | null;
  gravar(texto: string): void;
}

export function rotinasNaMemoria(texto: string | null = null): GuardaDasRotinas {
  return { ler: () => texto, gravar: (t) => void (texto = t) };
}

export const rotinasDoNavegador = (): GuardaDasRotinas => ({ ler: () => localStorage.getItem(CHAVE), gravar: (t) => localStorage.setItem(CHAVE, t) });

type Entregar = (sessao: string, texto: string, demorou?: () => void) => Promise<Entrega>;

export class Rotinas {
  private lista: Rotina[];
  private ouvintes = new Set<() => void>();
  /** A sessão que cada rotina abriu desde que o app abriu. */
  private sessoes = new Map<string, string>();
  private rodando = new Set<string>();

  constructor(
    private bancada: Bancada,
    private guarda: GuardaDasRotinas,
  ) {
    let texto: string | null = null;
    try {
      texto = guarda.ler();
    } catch {
      // Sem armazenamento, a lista vale até fechar.
    }
    this.lista = lerRotinas(texto);
  }

  ver = (): Rotina[] => this.lista;
  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  };
  agora = (): string => agoraAqui(this.bancada);
  estaRodando = (id: string): boolean => this.rodando.has(id);
  /** A sessão da última vez, se ela ainda está aberta. */
  sessaoDe(id: string): string | null {
    const s = this.bancada.sessao(this.sessoes.get(id) ?? "");
    return s && viva(s) ? s.id : null;
  }

  mudar(f: (lista: Rotina[]) => Rotina[]): void {
    this.lista = f(this.lista);
    try {
      this.guarda.gravar(JSON.stringify(this.lista));
    } catch (e) {
      this.bancada.recado(`As rotinas não ficaram guardadas: ${motivoDe(e)}. Elas valem até fechar o Tenancy.`, true);
    }
    for (const o of this.ouvintes) o();
  }

  private trocar(id: string, m: Partial<Rotina>): void {
    this.mudar((l) => l.map((r) => (r.id === id ? { ...r, ...m } : r)));
  }

  /** As que pedem para rodar nesta hora. Cada hora marcada se atende uma vez, até quando a sessão não abre. */
  olhar(entregar: Entregar): void {
    const agora = this.agora();
    for (const r of this.lista) {
      const marcada = horaDeRodar(r, agora);
      if (!marcada) continue;
      this.trocar(r.id, { atendida: marcada });
      void this.rodar(r.id, entregar);
    }
  }

  /** Abre uma sessão à vista e entrega o pedido nela. Devolve a sessão, ou `null` quando não abriu. */
  async rodar(id: string, entregar: Entregar, abriu?: (sessao: string) => void): Promise<string | null> {
    const r = this.lista.find((x) => x.id === id);
    if (!r || !r.pedido.trim() || (this.rodando.has(id) && !this.sessaoDe(id))) return null;
    const agora = this.agora();
    const quando = `${diaCurto(agora.slice(0, 10))}, às ${horaCurta(agora.slice(11))}`;
    const ia = NOME_DA_IA[r.ia];
    const naoRodou = (porque: string) => {
      this.trocar(id, { ultima: `Em ${quando}, não rodou: ${porque}.` });
      this.bancada.recado(`A rotina ${r.nome} não rodou: ${porque}.`, true);
      return null;
    };
    if (this.sessaoDe(id)) return naoRodou("a sessão da última vez ainda está aberta");
    this.rodando.add(id);
    try {
      const v = await this.bancada.mao.cli.versao(r.ia);
      if (!("codigo" in v) || v.codigo !== 0) return naoRodou(`o ${ia} não respondeu neste computador`);
      const s = await this.bancada.abrir({ programa: r.ia, pasta: r.pasta, nome: r.nome });
      this.sessoes.set(id, s.id);
      this.trocar(id, { ultima: `Em ${quando}, abriu a sessão.` });
      if (abriu) abriu(s.id);
      else this.bancada.recado(`A rotina ${r.nome} começou, na sessão de mesmo nome.`, false);
      const entrega = await entregar(s.id, r.pedido, () => this.bancada.recado(`O pedido de ${r.nome} entra quando o ${ia} mostrar a caixa livre. Se ele pergunta algo, responda na sessão.`, false));
      if (entrega === "saiu") return naoRodou(`o ${ia} fechou antes de receber o pedido`);
      if (entrega === "sem-colar") return naoRodou(`o ${ia} não aceitou a colagem`);
      if (entrega === "na-caixa") this.bancada.recado(`O pedido de ${r.nome} está na caixa do ${ia}: confira e aperte Enter.`, false);
      this.trocar(id, { ultima: `Em ${quando}, ${entrega === "na-caixa" ? "o pedido ficou na caixa, à espera do Enter" : `o ${ia} recebeu o pedido`}.` });
      return s.id;
    } catch (e) {
      return naoRodou(motivoDe(e));
    } finally {
      this.rodando.delete(id);
      for (const o of this.ouvintes) o();
    }
  }
}

export const oQueFalta = (r: Rotina): string => {
  const f = faltaPara(r);
  return f.length ? `Falta dizer ${f.length > 1 ? `${f.slice(0, -1).join(", ")} e ${f.at(-1)}` : f[0]}.` : "";
};
