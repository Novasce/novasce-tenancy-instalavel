// Quem responde a um pedido: a regra que sugere a IA, o modelo e o esforço. É uma conta
// sobre o texto, feita neste computador: não chama IA nenhuma, não grava e não decide.
// Os casos estão em casos-de-prova/escolha (CP-ESC).

export type QuemResponde = "claude" | "codex" | "agy";
export type Forca = "leve" | "medio" | "forte";
export type AssuntoForte = "contratos" | "dinheiro" | "cliente" | "no-ar";

/** Os assuntos que a pessoa pode mandar sempre no mais forte, e por que palavras se reconhecem (sem acento). */
export const ASSUNTOS: { id: AssuntoForte; nome: string; palavras: RegExp }[] = [
  { id: "contratos", nome: "Contratos", palavras: /\b(contrat(o|os|ual|uais)|clausulas?|assinaturas?|termos? de)\b/ },
  { id: "dinheiro", nome: "Dinheiro", palavras: /\b(dinheiro|caixa(?! de (texto|busca|entrada|dialogo|selecao))|pagar|pagamentos?|cobrar|cobrancas?|impostos?|fechamento|orcamentos?|faturas?|boletos?|precos?)\b/ },
  { id: "cliente", nome: "Mensagem para cliente", palavras: /\b(clientes?|propostas?)\b/ },
  { id: "no-ar", nome: "O que vai ao ar", palavras: /\b(publicar|publicacao|publique|no ar|ao ar|producao|deploy|lancar|lancamento)\b/ },
];

const DIFICIL = /\b(arquitetura|migrar|migracao|refator\w*|seguranca|senhas?|apagar|apague|banco de dados|desempenho|investig\w*|planej\w*|do zero)\b/;
const PEQUENO = /^(por favor,? )?(troc|mud|corrij|corrig|arrum|tir|renome|traduz|resum|list|alinh|aument|diminu)\w*/;
/** Um defeito se diz em poucas palavras e nem sempre é pequeno. */
const DEFEITO = /\b(bugs?|erros?|falhas?|quebr\w*|trav\w*|as vezes)\b/;
/** Até aqui uma mudança pequena é pequena; acima do outro número, o pedido é longo. */
const PALAVRAS_DO_PEQUENO = 16;
const PALAVRAS_DO_LONGO = 120;
const ITENS_DO_LONGO = 4;
/** O limite do plano a partir do qual a sugestão procura outra IA com folga: o mesmo da atenção do Relatório. */
const QUASE_CHEIO = 80;

const NOME: Record<QuemResponde, string> = { claude: "Claude", codex: "ChatGPT", agy: "Gemini" };

/** Só do Claude o app sabe quais modelos existem e qual é mais forte: são os nomes que a CLI dele entende. */
const MODELO: Record<QuemResponde, Record<Forca, string> | null> = { claude: { leve: "haiku", medio: "sonnet", forte: "opus" }, codex: null, agy: null };
const ESFORCO = { leve: "baixo", medio: "médio", forte: "alto" } as const;

export interface IaDisponivel {
  quem: QuemResponde;
  instalada: boolean;
  /** Quanto do limite do plano já foi, de 0 a 100; null quando a CLI não diz. */
  usado: number | null;
}

export interface Sugestao {
  quem: QuemResponde;
  forca: Forca;
  /** null: o padrão da CLI. */
  modelo: string | null;
  esforco: "baixo" | "médio" | "alto";
  porque: string;
}

const dobrar = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** A força que o pedido pede, e por quê. O que a pessoa marcou vem antes de tudo; na dúvida, o do meio. */
function forcaDoPedido(pedido: string, sempreNoForte: AssuntoForte[]): { forca: Forca; porque: string; marcado: boolean } {
  const t = dobrar(pedido).trim();
  const palavras = t.split(/\s+/).length;
  const itens = pedido.split(/\r?\n/).filter((l) => /^\s*([-*•]|\d+[.)])\s/.test(l)).length;
  const marcado = ASSUNTOS.find((a) => sempreNoForte.includes(a.id) && a.palavras.test(t));
  if (marcado) return { forca: "forte", porque: `Você marcou ${marcado.nome} para ir sempre no mais forte.`, marcado: true };
  if (DIFICIL.test(t)) return { forca: "forte", porque: "Fala de algo difícil de desfazer ou de acertar de primeira.", marcado: false };
  if (palavras > PALAVRAS_DO_LONGO || itens >= ITENS_DO_LONGO) return { forca: "forte", porque: "É um pedido longo ou com várias partes.", marcado: false };
  if (palavras <= PALAVRAS_DO_PEQUENO && PEQUENO.test(t) && !DEFEITO.test(t)) return { forca: "leve", porque: "É uma mudança pequena, dita em poucas palavras.", marcado: false };
  return { forca: "medio", porque: "É um pedido comum, nem pequeno nem difícil.", marcado: false };
}

/**
 * A sugestão para um pedido, ou null sem texto ou sem IA instalada. Responde a primeira
 * instalada, na ordem Claude, ChatGPT, Gemini; passa para outra só quando o limite dela está
 * quase cheio e a outra diz que tem folga. Assunto marcado não muda de IA por causa do limite.
 */
export function sugerir(pedido: string, ias: IaDisponivel[], sempreNoForte: AssuntoForte[]): Sugestao | null {
  const prontas = (["claude", "codex", "agy"] as const).flatMap((q) => ias.find((i) => i.quem === q && i.instalada) ?? []);
  if (!pedido.trim() || !prontas.length) return null;
  const { forca, porque, marcado } = forcaDoPedido(pedido, sempreNoForte);
  const primeira = prontas[0];
  const cheia = !marcado && primeira.usado !== null && primeira.usado >= QUASE_CHEIO;
  const comFolga = cheia ? prontas.find((i) => i.usado !== null && i.usado < QUASE_CHEIO) : undefined;
  const { quem } = comFolga ?? primeira;
  const limite = comFolga ? ` O ${NOME[primeira.quem]} já usou ${Math.floor(primeira.usado!)}% do limite, e o ${NOME[quem]} tem folga.` : "";
  return { quem, forca, modelo: MODELO[quem]?.[forca] ?? null, esforco: ESFORCO[forca], porque: porque + limite };
}
