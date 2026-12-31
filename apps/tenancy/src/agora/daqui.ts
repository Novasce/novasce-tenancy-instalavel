// O que é deste computador no Agora: as sessões que esperam e o Fechar o dia.
// Nada daqui fala com o Tenancy.
import { item, itensDoTenancy, leituraInteira, PEDIDO_DE_PASSAGEM, planoDoFecho, visiveis, type ItemDoAgora, type Lido, type LinhaDoFecho, type PlanoDoFecho, type SessaoNoFecho } from "@novasce/agora";
import { pastasEm } from "@novasce/pastas";
import type { EstadoDaConta } from "@novasce/tenancy";
import { viva, type Bancada, type SessaoDaBancada } from "../bancada/bancada";
import { listarForaDaMain } from "../bancada/guardas";
import { ehMotor, NOME_DA_IA } from "../bancada/modelo";
import { passagemDe } from "../bancada/passagem";
import { filaDaSuaVez } from "../bancada/quem-espera";
import type { Telas } from "../bancada/telas";

export function itensDaqui(bancada: Bancada, telas: Pick<Telas, "pedidos">): ItemDoAgora[] {
  return filaDaSuaVez(bancada).map((s) => {
    const pergunta = s.estado === "pediu-permissao";
    return item({
      id: `sessao-${s.id}`,
      tipo: pergunta ? "pergunta" : "sessao",
      linha: null,
      titulo: pergunta ? `${s.nome} pergunta` : `${s.nome} espera você`,
      apoio: (pergunta ? telas.pedidos.get(s.id)?.frase : s.ultimaFala) || (pergunta ? "A IA pediu permissão." : "Terminou e espera a próxima instrução."),
      verbo: pergunta ? "Responder na sessão" : "Abrir a sessão",
      leva: { tipo: "sessao", id: s.id },
      desde: s.estadoDesde,
      local: true,
    });
  });
}

/** O que o Agora conta: `todos`, em qualquer linha, e `itens`, os da linha escolhida. A tela e o menu saem daqui. */
export function oQueEspera(p: { lido: Lido; conta: EstadoDaConta; bancada: Bancada; telas: Pick<Telas, "pedidos">; comSessoes: boolean }): { todos: ItemDoAgora[]; itens: ItemDoAgora[]; inteiro: boolean } {
  const { eu, fase, escolha } = p.conta;
  const todos = [...(eu ? itensDoTenancy(p.lido, eu) : []), ...(p.comSessoes ? itensDaqui(p.bancada, p.telas) : [])];
  // Fora da conta não há empresa a ler: as sessões são tudo.
  return { todos, itens: visiveis(todos, escolha), inteiro: eu ? leituraInteira(p.lido) : fase === "fora" || fase === "entrando" };
}

async function situacaoDe(bancada: Bancada, s: SessaoDaBancada): Promise<SessaoNoFecho["situacao"]> {
  if (!ehMotor(s.programa)) return "terminal";
  if (s.estado === "pediu-permissao") return "pediu-permissao";
  if (!["livre", "parada", "terminou"].includes(s.estado)) return "trabalhando";
  if ((await passagemDe(bancada.mao, s))?.length) return "pronta";
  return s.estado === "terminou" ? "esperando" : "parada";
}

/** Lê este computador e monta o plano; não muda nada. */
export async function lerPlano(bancada: Bancada): Promise<PlanoDoFecho> {
  const { mao } = bancada;
  const brain = mao.arquivos.brain();
  const [sessoes, notas, fora, envios] = await Promise.all([
    Promise.all(
      bancada
        .abertas()
        .filter((s) => s.terminal && viva(s))
        .map(async (s): Promise<SessaoNoFecho> => ({ id: s.id, nome: s.nome, motor: ehMotor(s.programa) ? NOME_DA_IA[s.programa] : "", situacao: await situacaoDe(bancada, s) })),
    ),
    mao.git(brain, ["status", "--porcelain"]).then(
      (r) => (r.codigo === 0 ? r.saida.split("\n").filter((l) => l.trim()).length : 0),
      () => 0,
    ),
    listarForaDaMain(bancada).catch(() => []),
    pastasEm(mao.arquivos.arquivos(), `${brain}/envios/a-enviar`).then(
      (p) => p.length,
      () => 0,
    ),
  ]);
  return planoDoFecho({
    sessoes,
    notasSemVersao: notas,
    foraDaPrincipal: fora.map((b) => ({ repo: b.repo.split(/[\\/]/).pop() ?? b.repo, branch: b.nome, commits: b.commitsForaDaMain })),
    enviosASair: envios,
  });
}

export interface ResultadoDoFecho {
  fechadas: number;
  pedidas: number;
  /** As que mudaram, não fecharam ou não receberam o pedido. */
  ficaram: string[];
}

/** Faz só o que está marcado, conferindo de novo cada sessão: quem voltou a trabalhar não se toca. */
export async function arrumar(bancada: Bancada, telas: Pick<Telas, "entregar">, linhas: LinhaDoFecho[]): Promise<ResultadoDoFecho> {
  const r: ResultadoDoFecho = { fechadas: 0, pedidas: 0, ficaram: [] };
  await Promise.all(
    linhas.map(async ({ acao }) => {
      const s = bancada.sessao(acao.sessao);
      if (!s) return;
      const situacao = s.terminal && viva(s) ? await situacaoDe(bancada, s) : null;
      if (acao.tipo === "fechar" && situacao === "pronta") {
        if ((await bancada.encerrar([s.id])).encerradas.includes(s.id)) return void r.fechadas++;
      } else if (acao.tipo === "pedir-passagem" && (situacao === "parada" || situacao === "esperando")) {
        if ((await telas.entregar(s.id, PEDIDO_DE_PASSAGEM)) === "entregue") return void r.pedidas++;
      }
      r.ficaram.push(s.nome);
    }),
  );
  return r;
}

export function fraseDoResultado(r: ResultadoDoFecho): string {
  const fez = [
    ...(r.fechadas ? [r.fechadas === 1 ? "1 sessão fechada" : `${r.fechadas} sessões fechadas`] : []),
    ...(r.pedidas ? [r.pedidas === 1 ? "1 passagem pedida" : `${r.pedidas} passagens pedidas`] : []),
  ];
  return `${fez.length ? `${fez.join(" e ")}.` : "Nada mudou."}${r.ficaram.length ? ` Ficou como estava: ${r.ficaram.join(", ")}.` : ""}`;
}
