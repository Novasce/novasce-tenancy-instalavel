// A conta de um período: entram as sessões lidas e a janela; sai o que a tela mostra.
//
// As horas de IA somam os trechos de cada sessão cortados na janela; as da pessoa são a
// união deles. O custo de uma sessão se reparte pelas horas dela: a que atravessa a semana
// deixa em cada uma a parte do que fez ali.
import { custoDaSoma, precoDe } from "./preco";
import type { Periodo } from "./periodo";
import type { Fonte, SessaoLida, Trecho } from "./tipos";

/** O agy só grava o pedido da pessoa: a resposta dele vale 5 minutos depois do último. */
export const CAUDA_DO_AGY_MS = 5 * 60_000;

export interface Sessao extends SessaoLida {
  fonte: Fonte;
}

export interface Custo {
  /** Em dólares, pelo preço de tabela ou como o Claude gravou; null sem nenhum número. */
  dolares: number | null;
  /** Falso quando falta parte: a tela diz "a partir de". */
  inteiro: boolean;
}

export interface SessaoNoPeriodo {
  chave: string;
  fonte: Fonte;
  pasta: string;
  trechos: Trecho[];
  ms: number;
  custo: Custo;
}

export interface PastaNoPeriodo {
  nome: string;
  ms: number;
  sessoes: number;
  custo: Custo;
}

export interface Conta {
  msDeIA: number;
  msDaPessoa: number;
  porFonte: Record<Fonte, number>;
  pastas: PastaNoPeriodo[];
  /** Da mais longa para a mais curta. */
  sessoes: SessaoNoPeriodo[];
  custo: Custo;
  /** Modelos usados no período que a tabela não tem. */
  semPreco: string[];
}

export function trechosDaConta(s: Sessao): Trecho[] {
  const ultimo = s.trechos[s.trechos.length - 1];
  return s.fonte === "agy" && ultimo ? [...s.trechos.slice(0, -1), [ultimo[0], ultimo[1] + CAUDA_DO_AGY_MS]] : s.trechos;
}

/** O que cai dentro de [de, ate): um trecho que atravessa a meia-noite deixa em cada dia a parte dele. */
export function cortar(trechos: Trecho[], de: number, ate: number): Trecho[] {
  return trechos.map(([i, f]): Trecho => [Math.max(i, de), Math.min(f, ate)]).filter(([i, f]) => f > i);
}

export const duracaoDe = (trechos: Trecho[]): number => trechos.reduce((n, [i, f]) => n + f - i, 0);

/** O tempo em que ao menos um estava ativo. */
export function uniao(trechos: Trecho[]): number {
  let total = 0;
  let ate = -Infinity;
  for (const [i, f] of [...trechos].sort((a, b) => a[0] - b[0])) {
    if (f <= ate) continue;
    total += f - Math.max(i, ate);
    ate = f;
  }
  return total;
}

/** O custo da sessão inteira. O que o próprio Claude gravou vence a soma dos tokens. */
export function custoDaSessao(s: Sessao): Custo & { semPreco: string[] } {
  if (s.fonte !== "claude") return { dolares: null, inteiro: true, semPreco: [] };
  if (s.custoGravado !== null) return { dolares: s.custoGravado, inteiro: true, semPreco: [] };
  let dolares: number | null = null;
  const semPreco: string[] = [];
  for (const [modelo, soma] of Object.entries(s.modelos)) {
    const p = precoDe(modelo);
    if (p) dolares = (dolares ?? 0) + custoDaSoma(soma, p);
    else semPreco.push(modelo);
  }
  return { dolares, inteiro: semPreco.length === 0, semPreco };
}

export function somarCustos(custos: Custo[]): Custo {
  const com = custos.filter((c) => c.dolares !== null);
  return { dolares: com.length ? com.reduce((n, c) => n + c.dolares!, 0) : null, inteiro: custos.every((c) => c.inteiro) };
}

/** O repositório, quando a sessão rodou num (`repos/<nome>`, também de dentro de um worktree); senão, a pasta. */
export function nomeDaPasta(caminho: string): string {
  const partes = caminho.split(/[\\/]+/).filter(Boolean);
  const repo = partes.lastIndexOf("repos");
  return (repo >= 0 && partes[repo + 1]) || partes[partes.length - 1] || "sem pasta";
}

export function contar(sessoes: Sessao[], p: Pick<Periodo, "inicio" | "fim">, agora: number): Conta {
  const ate = Math.max(p.inicio, Math.min(p.fim, agora));
  const linhas: SessaoNoPeriodo[] = [];
  const porFonte: Record<Fonte, number> = { claude: 0, codex: 0, agy: 0 };
  const semPreco = new Set<string>();
  for (const s of sessoes) {
    const todos = trechosDaConta(s);
    const trechos = cortar(todos, p.inicio, ate);
    const ms = duracaoDe(trechos);
    const total = duracaoDe(todos);
    // Um registro só não tem duração, mas a sessão existiu: entra pelo dia dela.
    const instante = total === 0 && todos.length > 0 && todos[0][0] >= p.inicio && todos[0][0] < ate;
    if (!ms && !instante) continue;
    const c = custoDaSessao(s);
    c.semPreco.forEach((m) => semPreco.add(m));
    linhas.push({
      chave: `${s.fonte}:${s.id}`,
      fonte: s.fonte,
      pasta: nomeDaPasta(s.pasta),
      trechos: instante ? todos : trechos,
      ms,
      custo: { dolares: c.dolares === null ? null : instante ? c.dolares : (c.dolares * ms) / total, inteiro: c.inteiro },
    });
    porFonte[s.fonte] += ms;
  }
  linhas.sort((a, b) => b.ms - a.ms || a.chave.localeCompare(b.chave));
  const nomes = [...new Set(linhas.map((l) => l.pasta))];
  const pastas = nomes.map((nome): PastaNoPeriodo => {
    const dela = linhas.filter((l) => l.pasta === nome);
    return { nome, ms: dela.reduce((n, l) => n + l.ms, 0), sessoes: dela.length, custo: somarCustos(dela.map((l) => l.custo)) };
  });
  pastas.sort((a, b) => b.ms - a.ms || a.nome.localeCompare(b.nome));
  return {
    msDeIA: linhas.reduce((n, l) => n + l.ms, 0),
    msDaPessoa: uniao(linhas.flatMap((l) => l.trechos)),
    porFonte,
    pastas,
    sessoes: linhas,
    custo: somarCustos(linhas.map((l) => l.custo)),
    semPreco: [...semPreco].sort(),
  };
}
