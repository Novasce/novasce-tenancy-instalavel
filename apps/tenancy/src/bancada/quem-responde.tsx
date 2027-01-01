// A IA escolhe quem responde: a caixa do pedido na Nova sessão, com a sugestão, e a parte
// dela nos Ajustes. Só existe com a cara nova e o interruptor ligados. A sugestão é texto na
// tela até a pessoa tocar em Usar; depois de a sessão abrir, nada aqui a alcança.
import { useEffect, useState, useSyncExternalStore } from "react";
import { DE_ONDE_VEM_O_PRECO, DIAS_DO_PRECO_ANTES, fraseDoPrecoAntes, usadoDoLimite, type Familia, type LeituraDoRelatorio } from "@novasce/relatorio";
import { ASSUNTOS, sugerir, type AssuntoForte, type Forca, type Sugestao } from "@novasce/sessoes";
import type { Escolhas } from "../casca/preferencias";
import type { Bancada, SessaoDaBancada } from "./bancada";
import type { ContaDoClaude } from "./contas";
import { ehMotor, NOME_DA_IA } from "./modelo";
import type { Telas } from "./telas";
import "../cara/escolha.css";

/** O que o App dá à folha quando a escolha está ligada. */
export interface Escolhedor {
  pedido: string;
  mudarPedido: (texto: string) => void;
  sempreNoForte: AssuntoForte[];
  /** A leitura do Relatório: de lá vêm o limite de cada conta e a média do preço. */
  leitura: LeituraDoRelatorio;
  /** Entrega o pedido à sessão que acabou de abrir. */
  entregar: (s: SessaoDaBancada, texto: string) => Promise<void>;
}

const FORCA: Record<Forca, string> = { leve: "mais leve", medio: "médio", forte: "mais forte" };
const LETRAS_DO_PEDIDO = 60_000;

/** "Claude, mais leve (haiku), esforço baixo". */
const porExtenso = (s: Sugestao) => `${NOME_DA_IA[s.quem]}, ${FORCA[s.forca]}${s.modelo ? ` (${s.modelo})` : ""}, esforço ${s.esforco}`;

const NAO_E_COBRANCA = "Não é uma cobrança: quem usa por assinatura paga só a mensalidade.";

export function QuemResponde(
  p: Escolhedor & {
    clis: Record<string, string>;
    conta: string;
    contas: ContaDoClaude[];
    agora: number;
    /** O que a folha vai abrir agora. */
    atual: { ia: string; modelo: string; esforco: string };
    fixou: boolean;
    usar: (s: Sugestao) => void;
  },
) {
  const lido = useSyncExternalStore(p.leitura.ouvir, p.leitura.ver);
  const [desde] = useState(() => p.agora - DIAS_DO_PRECO_ANTES * 86_400_000);
  const pastas = p.contas.map((c) => c.pasta);
  useEffect(() => {
    void p.leitura.ler(pastas, desde);
    return () => p.leitura.parar();
  }, [p.leitura, desde, pastas.join("\n")]);

  const usado = (id: string) => usadoDoLimite(lido.uso, p.contas, id, p.agora);
  const conferindo = Object.values(p.clis).includes("conferindo…");
  const s = conferindo
    ? null
    : sugerir(
        p.pedido,
        [
          { quem: "claude", instalada: p.clis.claude === "pronto", usado: usado(`claude:${p.conta}`) },
          { quem: "codex", instalada: p.clis.codex === "pronto", usado: usado("codex") },
          { quem: "agy", instalada: p.clis.agy === "pronto", usado: null },
        ],
        p.sempreNoForte,
      );
  const igual = !!s && p.atual.ia === s.quem && p.atual.modelo === (s.modelo ?? "") && p.atual.esforco === s.esforco;
  // Num shell ou comando a pessoa ainda não disse quem responde.
  const fixou = p.fixou && ehMotor(p.atual.ia);
  const jaLeu = lido.desde !== null && lido.desde <= desde;
  const preco = !s
    ? null
    : !s.modelo
      ? { frase: `Sem número: o ${NOME_DA_IA[s.quem]} não grava custo. O modelo é o padrão dele, e só o esforço muda.`, temNumero: false }
      : !jaLeu
        ? { frase: lido.fase === "erro" ? "Sem número: não deu para ler os registros deste computador." : "Lendo os registros deste computador para achar o preço.", temNumero: false }
        : fraseDoPrecoAntes(lido.sessoes, s.modelo as Familia, p.agora);

  return (
    <div className="quem-responde">
      <span className="rotulo-de-campo">o pedido</span>
      <textarea className="campo" aria-label="pedido" placeholder="Escreva o que você quer. A sugestão de quem responde aparece embaixo." maxLength={LETRAS_DO_PEDIDO} value={p.pedido} onChange={(e) => p.mudarPedido(e.target.value)} />
      <div className="sugestao" data-regiao="sugestao" data-vale={igual ? "sugestao" : fixou ? "pessoa" : undefined}>
        <div className="sugestao-textos" aria-live="polite">
          <p className="sugestao-quem" data-regiao="sugestao-quem">
            {s ? (
              <>
                <strong>Sugestão: {porExtenso(s)}.</strong> {s.porque}
              </>
            ) : !p.pedido.trim() ? (
              "Escreva o pedido para ver a sugestão. Sem pedido, a sessão abre como sempre."
            ) : conferindo ? (
              "Conferindo quais IAs estão instaladas."
            ) : (
              "Nenhuma das três IAs respondeu neste computador: não há o que sugerir."
            )}
          </p>
          <p className="explica sugestao-preco" data-regiao="sugestao-preco" title={preco?.temNumero ? DE_ONDE_VEM_O_PRECO : undefined}>
            {preco ? `${preco.frase}${preco.temNumero ? ` ${NAO_E_COBRANCA}` : ""}` : ""}
          </p>
        </div>
        <div className="sugestao-pe">
          <span data-regiao="sugestao-vale">{!s ? "" : igual ? "É assim que vai abrir." : fixou ? "Vale o que você escolheu embaixo." : "Nada muda sem o seu toque."}</span>
          <button type="button" className="secundario" data-regiao="usar-a-sugestao" disabled={!s || igual} onClick={() => s && p.usar(s)}>
            Usar a sugestão
          </button>
        </div>
      </div>
    </div>
  );
}

/** O pedido escrito na folha entra na CLI como no Para continuar. Se ela não o receber, ele volta para a folha. */
export async function entregarOPedido(bancada: Bancada, telas: Telas, s: SessaoDaBancada, texto: string, devolver: () => void): Promise<void> {
  const ia = ehMotor(s.programa) ? NOME_DA_IA[s.programa] : s.programa;
  const r = await telas.entregar(s.id, texto, () => bancada.recado(`O pedido entra sozinho quando o ${ia} mostrar a caixa livre. Se ele pergunta algo, responda na sessão.`, false));
  if (r === "entregue") return;
  if (r === "na-caixa") return bancada.recado(`O pedido está na caixa do ${ia}: confira e aperte Enter.`, false);
  devolver();
  bancada.recado(`${r === "saiu" ? `O ${ia} fechou antes de receber o pedido.` : `O ${ia} não aceitou a colagem: a sessão ficou aberta sem o pedido.`} O texto voltou para a Nova sessão.`, true);
}

/** Ligar a sugestão e dizer o que vai sempre no mais forte. */
export function SecaoDeQuemResponde(p: { escolhas: Escolhas; mudar: (e: Escolhas) => void }) {
  const { iaEscolhe, sempreNoForte } = p.escolhas;
  return (
    <section className="grupo" data-regiao="quem-responde">
      <h2>Quem responde</h2>
      <button type="button" role="switch" className="interruptor" aria-checked={iaEscolhe} onClick={() => p.mudar({ ...p.escolhas, iaEscolhe: !iaEscolhe })}>
        <span className="interruptor-trilho" aria-hidden="true" />
        A IA escolhe quem responde
      </button>
      <p className="explica">
        Em Nova sessão você escreve o pedido, e aparece uma sugestão de IA, modelo e esforço, com o porquê. Nada muda sem o seu toque, e nunca numa sessão que já abriu. A conta é feita neste computador, sem chamar IA nenhuma.
      </p>
      <h3>Sempre no mais forte</h3>
      <div className="segmentado" role="group" aria-label="Sempre no mais forte">
        {ASSUNTOS.map((a) => {
          const marcado = sempreNoForte.includes(a.id);
          return (
            <button key={a.id} type="button" className={marcado ? "chip ativo" : "chip"} aria-pressed={marcado} disabled={!iaEscolhe} onClick={() => p.mudar({ ...p.escolhas, sempreNoForte: marcado ? sempreNoForte.filter((x) => x !== a.id) : [...sempreNoForte, a.id] })}>
              {a.nome}
            </button>
          );
        })}
      </div>
      <p className="explica">Quando o pedido fala de um destes assuntos, a sugestão não economiza.</p>
    </section>
  );
}
