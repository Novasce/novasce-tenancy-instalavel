// Abrir a sessão de uma pasta de Para continuar. O clique e o sim de longe passam por aqui: o
// mesmo mover, a mesma entrega e as mesmas frases.
import { abrirPasta, nomeDe, type Motor } from "@novasce/pastas";
import type { Bancada, SessaoDaBancada } from "../bancada/bancada";
import type { Entrega } from "../bancada/entrega";
import { NOME_DA_IA, type EscolhaDoModelo } from "../bancada/modelo";

/** Entrega o pedido a uma sessão aberta (as `Telas` leem o terminal dela). */
export type Entregar = (sessao: string, texto: string, demorou?: () => void) => Promise<Entrega>;

export interface AbrirDaFila {
  brain: string;
  pasta: string;
  motor: Motor;
  escolha: EscolhaDoModelo;
  entregar: Entregar;
  /** A sessão existe: quem clicou vai até ela. */
  aberta?: (id: string) => void;
  /** Sobe perguntando antes de agir, diga o que disser a configuração da CLI. */
  perguntaAntes?: true;
  /** Confere o texto que vai ser entregue. */
  confere?: (prompt: string) => Promise<boolean>;
}

/** Devolve se a IA recebeu o pedido; o que não deu certo já virou recado. */
export async function abrirDaFila(bancada: Bancada, p: AbrirDaFila): Promise<boolean> {
  const mao = bancada.mao;
  const ia = NOME_DA_IA[p.motor];
  let entrega: Entrega | null = null;
  let sessao: SessaoDaBancada | null = null;
  // A pasta só fica em continuados quando a CLI recebeu o pedido; sair do app espera a volta dela.
  const r = await bancada.acompanhar(abrirPasta(mao.arquivos.arquivos(), {
    brain: p.brain,
    pasta: p.pasta,
    app: "Tenancy",
    confere: p.confere,
    cliExiste: async () => {
      const v = await mao.cli.versao(p.motor);
      return "codigo" in v && v.codigo === 0;
    },
    iniciar: async (prompt) => {
      const s = await bancada.abrir({
        programa: p.motor,
        pasta: p.brain,
        nome: nomeDe(p.pasta),
        escolha: p.escolha,
        ...(p.perguntaAntes ? { perguntaAntes: true } : {}),
      });
      // Já com a origem: quem devolver a pasta durante a espera sabe que há uma sessão com ela.
      s.origem = `${p.brain}/continuar/continuados/${nomeDe(p.pasta)}`;
      sessao = s;
      p.aberta?.(s.id);
      entrega = await p.entregar(s.id, prompt, () =>
        bancada.recado(`O pedido entra sozinho quando o ${ia} mostrar a caixa livre. Se ele pergunta algo, responda na sessão.`, false),
      );
      if (entrega !== "entregue" && entrega !== "na-caixa") return false;
      if (entrega === "na-caixa") bancada.recado(`O pedido está na caixa do ${ia}: confira e aperte Enter.`, false);
      return true;
    },
  }));
  // O nome em continuados pode ter ganhado um " 2".
  if (sessao) (sessao as SessaoDaBancada).origem = r.abriu ? r.pasta : undefined;
  if (r.abriu) return true;
  const texto = {
    "sem-prompt": "O prompt.txt desta pasta está vazio: nada para abrir.",
    "prompt-fora": "O prompt.txt desta pasta é um atalho para fora das notas: não abri nem li.",
    "prompt-grande": "O pedido passa de 256 KB: abra a sessão e cole o que precisar.",
    "cli-ausente": `O ${ia} não está instalado neste computador. A instalação assistida chega com as ferramentas.`,
    mudou: "O pedido mudou enquanto abria: a sessão não abriu, e a pasta ficou onde estava.",
    "nao-moveu": "A pasta não saiu de a-continuar: a sessão não abriu.",
    "sessao-falhou": `${
      entrega === "saiu"
        ? `O ${ia} fechou antes de receber o pedido.`
        : entrega === "sem-colar"
          ? `O ${ia} não aceitou a colagem: a sessão ficou aberta sem o pedido. Copie o prompt e cole nela.`
          : // A Bancada já disse por que não abriu.
            bancada.recadoAtual?.erro
            ? bancada.recadoAtual.texto
            : "A sessão não abriu."
    } ${r.pasta === p.pasta ? "A pasta voltou para a-continuar." : "A pasta ficou em continuados: não consegui voltar com ela."}`,
  }[r.motivo!];
  bancada.recado(texto, true);
  return false;
}
