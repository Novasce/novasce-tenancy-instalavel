// Começar: do cartão nasce a sessão, e o cartão vai para Fazendo. Só com o clique da pessoa.
import { chaveDe, paraFazendo, pedidoDoCartao, podeComecar, type Meu, type Respostas } from "@novasce/agora";
import type { Motor } from "@novasce/pastas";
import type { Eu } from "@novasce/tenancy";
import type { Bancada } from "../bancada/bancada";
import { NOME_DA_IA } from "../bancada/modelo";
import type { Telas } from "../bancada/telas";
import type { Elos } from "./elos";

/** A primeira que estiver instalada. Quem quer escolher usa a folha Nova sessão. */
const MOTORES: Motor[] = ["claude", "codex", "agy"];

export class Comecos {
  private indo = new Set<string>();

  constructor(
    private bancada: Bancada,
    private telas: Pick<Telas, "entregar">,
    private respostas: Respostas,
    private elos: Elos,
    private irPara: (sessao: string) => void,
  ) {}

  private async instalada(): Promise<Motor | null> {
    const ha = await Promise.all(
      MOTORES.map((m) =>
        this.bancada.mao.cli.versao(m).then(
          (v) => "codigo" in v && v.codigo === 0,
          () => false,
        ),
      ),
    );
    return MOTORES[ha.indexOf(true)] ?? null;
  }

  /** Um clique, uma sessão: o segundo clique no mesmo cartão espera o primeiro. */
  async comecar(c: Meu, eu: Eu): Promise<void> {
    if (this.indo.has(c.id) || !podeComecar(c, eu)) return;
    this.indo.add(c.id);
    try {
      const motor = await this.instalada();
      if (!motor) return this.bancada.recado("Nenhuma IA está instalada neste computador. Nada abriu, e o cartão ficou onde estava.", true);
      const s = await this.bancada.abrir({ programa: motor, pasta: this.bancada.mao.arquivos.brain(), nome: c.titulo, escuro: this.bancada.escuro }).catch(() => null);
      // A Bancada já disse por que não abriu. O cartão fica onde estava.
      if (!s) return;
      this.elos.ligar(s, c.id, eu.id);
      const leva = paraFazendo(c, eu);
      if (leva) this.respostas.responder(leva);
      this.irPara(s.id);
      void this.bancada.acompanhar(this.entregar(s.id, motor, c));
    } finally {
      this.indo.delete(c.id);
    }
  }

  private async entregar(sessao: string, motor: Motor, c: Meu): Promise<void> {
    const ia = NOME_DA_IA[motor];
    const r = await this.telas.entregar(sessao, pedidoDoCartao(c), () => this.bancada.recado(`O pedido entra sozinho quando o ${ia} mostrar a caixa livre. Se ele pergunta algo, responda na sessão.`, false));
    if (r === "entregue") return;
    if (r === "na-caixa") return this.bancada.recado(`O pedido está na caixa do ${ia}: confira e aperte Enter.`, false);
    if (r === "sem-colar") return this.bancada.recado(`O ${ia} não aceitou a colagem: a sessão ficou aberta sem o pedido. Diga a ele o que fazer.`, true);
    // Fechou antes de receber: não houve trabalho, então não há o que perguntar, e o que esperava não sai.
    this.elos.soltar(c.id);
    const chave = chaveDe({ tipo: "comecar", id: c.id });
    const esperava = this.respostas.ver().get(chave)?.fase === "espera";
    this.respostas.desfazer(chave);
    this.bancada.recado(`O ${ia} fechou antes de receber o pedido.${esperava ? " O cartão ficou onde estava." : " Confira o cartão no Quadro."}`, true);
  }
}
