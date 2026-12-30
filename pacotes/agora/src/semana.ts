// O dinheiro da semana (`GET /finance/semanas`): só ler, só para quem cuida do dinheiro da Casa.
import { linhasAutorizadas, papelDe, type Eu } from "@novasce/tenancy";
import { objeto } from "./hora";

export interface Semana {
  /** "21/12 a 27/12". */
  periodo: string;
  /** Tudo em centavos. */
  entra: number;
  sai: number;
  saldoFim: number;
  vencidos: number;
  /** O caixa de partida não foi conferido com o banco: o saldo é estimado. */
  semPontoZero: boolean;
}

export const casaDe = (eu: Eu): string | null => linhasAutorizadas(eu).find((l) => l.kind === "CASA")?.slug ?? null;

/** A mesma porta da API. Quem não passa aqui nem pede. */
export function veDinheiro(eu: Eu): boolean {
  const papel = papelDe(linhasAutorizadas(eu).find((l) => l.kind === "CASA")?.papel);
  return papel === "ADMIN" || papel === "FINANCEIRO";
}

const centavos = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) ? v : null);
const diaDoMes = (v: unknown): string | null => {
  const m = typeof v === "string" ? /^\d{4}-(\d{2})-(\d{2})/.exec(v) : null;
  return m ? `${m[2]}/${m[1]}` : null;
};

/** A primeira semana. Valor que falta derruba a leitura: dinheiro nunca vira zero por engano. */
export function lerSemana(bruto: unknown): Semana | null {
  const d = objeto(bruto);
  const s = Array.isArray(d?.semanas) ? objeto(d.semanas[0]) : null;
  if (!d || !s) return null;
  const [entra, sai, saldoFim] = [centavos(s.entra), centavos(s.sai), centavos(s.saldoFim)];
  const [de, ate] = [diaDoMes(s.inicio), diaDoMes(s.fim)];
  if (entra === null || sai === null || saldoFim === null || !de || !ate) return null;
  return {
    periodo: `${de} a ${ate}`,
    entra,
    sai,
    saldoFim,
    vencidos: (Array.isArray(s.itens) ? s.itens : []).filter((i) => objeto(i)?.vencido === true).length,
    semPontoZero: objeto(d.caixa)?.semPontoZero === true,
  };
}

/** "R$ 1.234,56", com espaço comum. */
export function reais(c: number): string {
  return (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
}
