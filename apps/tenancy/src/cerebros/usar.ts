// Abrir uma sessão num cérebro e pedir uma habilidade nela. Só com o toque da pessoa. O pedido
// entra como colagem, quando a caixa da IA está livre, pelo mesmo caminho das Rotinas.
import { caminhoParaAIa, pedidoDaHabilidade, type Habilidade } from "@novasce/habilidades";
import type { Motor } from "@novasce/pastas";
import type { Bancada, SessaoDaBancada } from "../bancada/bancada";
import { cerebroDaPasta, type Cerebro } from "../bancada/cerebros";
import type { Entrega } from "../bancada/entrega";
import { ehMotor, NOME_DA_IA } from "../bancada/modelo";

export type Entregar = (sessao: string, texto: string, demorou?: () => void) => Promise<Entrega>;
export type Onde = { sessao: string } | { nova: Motor };

/** As sessões de IA abertas neste cérebro, da mais nova para a mais antiga. */
export async function sessoesDoCerebro(bancada: Bancada, c: Cerebro): Promise<SessaoDaBancada[]> {
  // Um espaço que é atalho para dentro do Pessoal é do Pessoal: vale o dono de verdade.
  const dono = (await cerebroDaPasta(bancada.mao, c.raiz))?.raiz;
  const abertas = bancada.abertas().filter((s) => s.terminal && ehMotor(s.programa) && s.estado !== "encerrando");
  const donos = await Promise.all(abertas.map((s) => cerebroDaPasta(bancada.mao, s.pasta)));
  return abertas.filter((_, i) => dono !== undefined && donos[i]?.raiz === dono).reverse();
}

/** O pedido como ele vai sair, para a pessoa ler antes. */
export async function pedidoPara(bancada: Bancada, h: Habilidade, c: Cerebro, onde: Onde, mais: string): Promise<string> {
  const arquivos = bancada.mao.arquivos.arquivos();
  const real = async (p: string) => await arquivos.caminhoReal(p);
  const pasta = "sessao" in onde ? (bancada.sessao(onde.sessao)?.pasta ?? "") : c.raiz;
  const mesma = pasta === c.raiz || (await real(pasta)) === (await real(c.raiz));
  return pedidoDaHabilidade(h, caminhoParaAIa(c.raiz, mesma ? c.raiz : pasta, h.caminho), mais);
}

/** Abre uma sessão na pasta do cérebro. Sem a ferramenta, ou sem subir, diz por quê e devolve null. */
export async function abrirNoCerebro(bancada: Bancada, motor: Motor, c: Cerebro, nome?: string): Promise<SessaoDaBancada | null> {
  const v = await bancada.mao.cli.versao(motor);
  if (!("codigo" in v) || v.codigo !== 0) {
    bancada.recado(`O ${NOME_DA_IA[motor]} não respondeu neste computador. Nenhuma sessão abriu.`, true);
    return null;
  }
  // Quem não subiu já virou recado na Bancada.
  return bancada.abrir({ programa: motor, pasta: c.raiz, nome, escuro: bancada.escuro }).catch(() => null);
}

/** Uma habilidade por vez em cada sessão: dois pedidos juntos se misturariam na caixa. */
const esperando = new WeakMap<Bancada, Set<string>>();

export async function usar(bancada: Bancada, entregar: Entregar, h: Habilidade, c: Cerebro, onde: Onde, mais: string, irParaSessao: (id: string) => void): Promise<void> {
  const nome = h.lida.nome ?? h.pasta;
  const s = "sessao" in onde ? bancada.sessao(onde.sessao) : await abrirNoCerebro(bancada, onde.nova, c, nome);
  if (!s) return "sessao" in onde ? bancada.recado("Essa sessão já não está aberta. O pedido não saiu.", true) : undefined;
  const indo = esperando.get(bancada) ?? new Set<string>();
  esperando.set(bancada, indo);
  if (indo.has(s.id)) return bancada.recado(`A sessão ${s.nome} ainda espera o pedido de antes. Este não saiu.`, true);
  if (!ehMotor(s.programa)) return;
  const ia = NOME_DA_IA[s.programa];
  indo.add(s.id);
  try {
    const pedido = await pedidoPara(bancada, h, c, "sessao" in onde ? onde : { sessao: s.id }, mais);
    irParaSessao(s.id);
    const r = await bancada.acompanhar(entregar(s.id, pedido, () => bancada.recado(`O pedido de ${nome} entra quando o ${ia} mostrar a caixa livre. Se ele pergunta algo, ou se há texto na caixa, resolva na sessão.`, false)));
    if (r === "entregue") bancada.recado(`O ${ia} recebeu o pedido de ${nome}.`, false);
    else if (r === "na-caixa") bancada.recado(`O pedido de ${nome} está na caixa do ${ia}: confira e aperte Enter.`, false);
    else if (r === "sem-colar") bancada.recado(`O ${ia} não aceitou a colagem: o pedido de ${nome} não entrou.`, true);
    else bancada.recado(`O ${ia} fechou antes de receber o pedido de ${nome}.`, true);
  } finally {
    indo.delete(s.id);
  }
}
