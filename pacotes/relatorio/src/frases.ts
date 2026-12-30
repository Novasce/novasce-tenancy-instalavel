// As frases e os números do relatório, como a tela os mostra.
import type { Conta, Custo } from "./conta";
import { TABELA_LIDA_EM } from "./preco";
import { relogio, type Alcance } from "./periodo";
import type { Falha, Fonte, Trecho } from "./tipos";

/** Cada ferramenta pelo produto que a pessoa conhece. */
export const PRODUTO: Record<Fonte, string> = { claude: "Claude", codex: "ChatGPT", agy: "Gemini" };

export const plural = (n: number, um: string, muitos: string): string => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : muitos}`;

/** "38 s", "41 min", "22 h 40". */
export function duracao(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const r = m % 60;
  return r ? `${Math.floor(m / 60)} h ${String(r).padStart(2, "0")}` : `${m / 60} h`;
}

/** A partir de 10 horas, só as horas: "213 h". */
export const horas = (ms: number): string => (ms >= 36_000_000 ? `${Math.round(ms / 3_600_000).toLocaleString("pt-BR")} h` : duracao(ms));

/** "US$ 1.018"; abaixo de um dólar, "menos de US$ 1". */
export function dinheiro(dolares: number): string {
  if (dolares > 0 && dolares < 1) return "menos de US$ 1";
  return `US$ ${Math.round(dolares).toLocaleString("pt-BR")}`;
}

/** "US$ 12", "a partir de US$ 12", "sem preço", ou null quando não há o que contar (ChatGPT e Gemini). */
export function fraseDoCusto(c: Custo): string | null {
  if (c.dolares === null) return c.inteiro ? null : "sem preço";
  // O mínimo de um número pequeno não é "menos de": diz o que se sabe.
  return c.inteiro ? dinheiro(c.dolares) : `a partir de US$ ${Math.floor(c.dolares).toLocaleString("pt-BR")}`;
}

const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** Quando a sessão começou: "09:12", "seg 09:12" na semana, "19/10 09:12" no mês. */
export function inicioNaLinha(quando: number, alcance: Alcance): string {
  const d = new Date(quando);
  if (alcance === "hoje") return relogio(quando);
  return `${alcance === "semana" ? SEMANA[d.getDay()] : `${d.getDate()}/${d.getMonth() + 1}`} ${relogio(quando)}`;
}

/** "09:12 às 10:40, 11:05 às 11:50"; depois de doze, quantos faltam. */
export function trechosPorExtenso(trechos: Trecho[], alcance: Alcance): string {
  const doze = trechos.slice(0, 12).map(([i, f]) => `${inicioNaLinha(i, alcance)} às ${relogio(f)}`);
  return trechos.length > 12 ? `${doze.join(", ")} e mais ${trechos.length - 12}` : doze.join(", ");
}

export function fraseDoPeriodo(c: Conta): string {
  if (!c.sessoes.length) return "Nenhuma sessão neste período.";
  const vezes = c.msDaPessoa > 0 ? c.msDeIA / c.msDaPessoa : 0;
  const juntas = vezes >= 1.05 ? `, em média ${vezes.toFixed(1).replace(".", ",")} sessões ao mesmo tempo` : "";
  return `${horas(c.msDeIA)} de IA em ${plural(c.sessoes.length, "sessão", "sessões")} e ${plural(c.pastas.length, "pasta", "pastas")}, ao longo de ${horas(c.msDaPessoa)}${juntas}.`;
}

export const NAO_E_GASTO = "Não é uma cobrança. É quanto o mesmo uso custaria pela API: quem usa por assinatura paga só a mensalidade.";
export const DE_ONDE_VEM_O_PRECO = `Preço de tabela da Anthropic lido em ${TABELA_LIDA_EM}. ChatGPT e Gemini não gravam custo.`;

/** Por que o número é o mínimo; vazio quando ele é inteiro. */
export function porQueAPartirDe(c: Conta, falhas: Falha[]): string {
  const partes: string[] = [];
  if (c.semPreco.length) partes.push(`${c.semPreco.length === 1 ? "modelo" : "modelos"} sem preço na tabela: ${c.semPreco.join(", ")}`);
  if (falhas.length) partes.push(plural(falhas.length, "arquivo que não abriu", "arquivos que não abriram"));
  return partes.length ? `Falta na conta: ${partes.join("; ")}.` : "";
}
