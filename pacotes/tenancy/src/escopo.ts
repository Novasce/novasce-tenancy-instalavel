// A linha escolhida: recorta a tela e o próximo pedido, nunca concede acesso.
// Quem autoriza é a API, a cada pedido.
import { linhasAutorizadas, papelDe, type Eu, type Linha, type Papel } from "./papel";

/** O valor do cabeçalho X-Linha: "todas" ou o slug de uma linha. */
export type Escolha = string;
export const TODAS: Escolha = "todas";

/** O seletor só existe com mais de uma linha. */
export function seletorAparece(linhas: Linha[]): boolean {
  return linhas.length > 1;
}

export function escolhaInicial(linhas: Linha[]): Escolha {
  return linhas.length === 1 ? linhas[0].slug : TODAS;
}

/** Uma escolha guardada só vale se a pessoa ainda alcança a linha. */
export function escolhaValida(escolha: Escolha | null, linhas: Linha[]): Escolha {
  if (escolha !== null && escolha !== TODAS && linhas.some((l) => l.slug === escolha)) return escolha;
  return escolhaInicial(linhas);
}

/**
 * O papel na escolha. "Todas" reúne acessos e não soma poderes: ali cada registro
 * vale pelo papel da linha dele (`papelDoRegistro`).
 */
export function papelEfetivo(eu: Eu, escolha: Escolha): Papel | "por-registro" | "por-produto" | "nenhum" {
  if (escolha === TODAS) return "por-registro";
  const linha = linhasAutorizadas(eu).find((l) => l.slug === escolha);
  if (!linha) return "nenhum";
  return papelDe(linha.papel) ?? (linha.produtos?.length ? "por-produto" : "nenhum");
}

const ROTULOS: Record<string, string> = {
  ADMIN: "Administrador",
  FINANCEIRO: "Financeiro",
  SUPPORT: "Suporte",
  DEV: "Desenvolvimento",
  VENDEDOR: "Vendas",
  MARKETING: "Design",
  SOCIO: "Sócio (só leitura)",
  SOCIO_DA_CASA: "Sócio da casa",
};

/** Como a pessoa lê o próprio papel numa linha. Só texto: não decide ação nenhuma. */
export function rotuloDoPapel(linha: Linha): string {
  if (linha.papel) return ROTULOS[linha.papel] ?? "Papel a conferir";
  return linha.produtos?.length ? "Acesso por produto" : "Sem papel nesta linha";
}
