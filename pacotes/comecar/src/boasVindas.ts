// O pedido que abre a sessão de boas-vindas (passo 6 do Começar).

export interface SecaoDoManual {
  titulo: string;
  texto: string;
}

export interface ContextoDasBoasVindas {
  /** Entrou com a conta do Tenancy. */
  conta: boolean;
  /** O nome da conta; null sem conta. */
  nome: string | null;
  /** O id do programa da IA: `claude`, `codex`, `agy` ou outro. */
  ia: string;
  /** A pasta Pessoal foi criada agora (`novas`) ou já tinha notas (`existentes`). */
  notas: "novas" | "existentes";
  linhas: string[];
  espacos: string[];
  sistema: string;
}

const PRODUTOS = new Map([
  ["claude", "Claude"],
  ["codex", "ChatGPT"],
  ["agy", "Gemini"],
]);

/** O nome do produto da IA; outro id sai como veio. */
export function produtoDaIa(id: string): string {
  return PRODUTOS.get(id) ?? id;
}

/**
 * O nome que vem da conta (linha, espaço, nome da pessoa) entra como dado, numa
 * linha só: quebra e caractere de controle viram espaço, e os espaços repetidos, um.
 */
export function umaLinha(texto: string): string {
  return texto.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, " ").replace(/ {2,}/g, " ").trim();
}

/** `nenhuma`, `A`, `A e B`, `A, B e C`. */
export function lista(itens: string[], vazia: string): string {
  itens = itens.map(umaLinha).filter(Boolean);
  if (itens.length === 0) return vazia;
  if (itens.length === 1) return itens[0];
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

export function fatosDoApp(c: ContextoDasBoasVindas): string[] {
  const nome = umaLinha(c.nome ?? "");
  const fatos = [
    !c.conta
      ? "- Nome: sem conta do Tenancy; pergunte o nome."
      : nome
        ? `- Nome: ${nome}, da conta do Tenancy.`
        : "- Nome: a conta do Tenancy não tem nome; pergunte o nome.",
    `- A sua IA: ${umaLinha(produtoDaIa(c.ia))}.`,
    c.notas === "novas"
      ? "- Suas notas: a pasta Pessoal foi criada agora e ainda não tem notas."
      : "- Suas notas: a pasta Pessoal já existia, com as notas da pessoa.",
  ];
  if (c.conta) {
    fatos.push(`- Linhas: ${lista(c.linhas, "nenhuma")}.`, `- Espaços: ${lista(c.espacos, "nenhum")}.`);
  } else {
    fatos.push("- Linhas e espaços: nenhum, sem conta do Tenancy.");
  }
  fatos.push(`- Sistema: ${umaLinha(c.sistema)}.`);
  return fatos;
}

/** O texto da casa, o que o app já sabe e, havendo, as seções do manual. Termina com `\n`. */
export function pedidoDeBoasVindas(pedido: string, manual: SecaoDoManual[], contexto: ContextoDasBoasVindas): string {
  let texto = `${pedido.trim()}\n\n## O que o app já sabe\n${fatosDoApp(contexto).join("\n")}\n`;
  if (manual.length > 0) {
    texto += "\n## O manual do Tenancy\n";
    for (const s of manual) texto += `\n### ${s.titulo}\n\n${s.texto.trim()}\n`;
  }
  return texto;
}
