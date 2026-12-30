// As contas do Claude: uma pasta de configuração por conta, dada à CLI pelo
// CLAUDE_CONFIG_DIR. O login é da própria CLI, na primeira sessão da conta; o app
// só guarda o nome e a pasta, nunca a senha. O preparo da pasta (o que é da pessoa,
// por atalho para a conta de sempre) é da mão: `crates/maos-comum/src/conta.rs`.
import type { ItemDaConta, MaoDoHost } from "../mao/tipos";

export interface ContaDoClaude {
  nome: string;
  pasta: string;
}

/** "Conta do Ateliê" vira `conta-do-atelie`. */
function apelido(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** A conta nova, com a pasta dela na casa da pessoa; ou por que não vale. */
export function contaNova(nome: string, contas: ContaDoClaude[], home: string): { conta: ContaDoClaude } | { recusa: string } {
  const limpo = nome.trim();
  const a = apelido(limpo);
  if (!a) return { recusa: "Dê um nome com letra ou número." };
  // Uma conta de uma versão de antes mora em `.claude-<apelido>`, e segue lá.
  const daConta = (c: ContaDoClaude) => (c.pasta.split("/").pop() ?? "").replace(/^\.claude-/, "");
  if (a === "principal" || contas.some((c) => daConta(c) === a || c.nome.toLowerCase() === limpo.toLowerCase())) return { recusa: "Já existe uma conta com esse nome." };
  return { conta: { nome: limpo, pasta: `${home.replace(/\/+$/, "")}/.claude-contas/${a}` } };
}

/** Cria a pasta e os atalhos que faltam. Vazio quando a pasta não é na casa da pessoa: essa é só dela. */
export async function prepararConta(mao: MaoDoHost, conta: ContaDoClaude): Promise<ItemDaConta[]> {
  const casa = `${mao.arquivos.home().replace(/\/+$/, "")}/`;
  return conta.pasta.startsWith(casa) ? mao.prepararConta(conta.pasta.slice(casa.length)) : [];
}

const NOME_DO_ITEM: Record<string, string> = { projects: "conversas", "settings.json": "ajustes", agents: "agentes", commands: "comandos", "output-styles": "estilos" };

/** O que não ligou, com o motivo; null quando tudo ligou. */
export function falhaDoPreparo(itens: ItemDaConta[]): string | null {
  const falhas = itens.flatMap((i) => (typeof i.estado === "object" ? [{ nome: NOME_DO_ITEM[i.nome] ?? i.nome, motivo: i.estado.falhou }] : []));
  return falhas.length ? `Não vieram da conta de sempre: ${falhas.map((f) => f.nome).join(", ")} (${falhas[0].motivo}).` : null;
}

export function contasValidas(bruto: unknown): ContaDoClaude[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.filter((c): c is ContaDoClaude => typeof c?.nome === "string" && typeof c?.pasta === "string" && c.pasta !== "").map(({ nome, pasta }) => ({ nome, pasta }));
}
