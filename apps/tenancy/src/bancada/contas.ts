// As contas do Claude: uma pasta de configuração por conta, dada à CLI pelo
// CLAUDE_CONFIG_DIR. O login é da própria CLI, na primeira sessão da conta; o app
// só guarda o nome e a pasta, nunca a senha.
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
  const pasta = `${home.replace(/\/+$/, "")}/.claude-${a}`;
  if (contas.some((c) => c.pasta === pasta || c.nome.toLowerCase() === limpo.toLowerCase())) return { recusa: "Já existe uma conta com esse nome." };
  return { conta: { nome: limpo, pasta } };
}

export function contasValidas(bruto: unknown): ContaDoClaude[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.filter((c): c is ContaDoClaude => typeof c?.nome === "string" && typeof c?.pasta === "string" && c.pasta !== "").map(({ nome, pasta }) => ({ nome, pasta }));
}
