// Para continuar (RC01, VL09): o prompt pronto para uma sessão nova, lido de
// continuar/ do brain e dos espaços. Abrir move para continuados antes da CLI
// subir; copiar não move; em espera fica à parte, sem abrir.
import {
  abrirPasta,
  copiarPrompt,
  lerLeiaDaPasta,
  listarParaContinuar,
  modeloDoLeia,
  moverSemSobrescrever,
  nomeDe,
  ondeParou,
  oQueEspera,
  type Leia,
  type Motor,
  type PastaParaContinuar,
} from "@novasce/pastas";
import { useEffect, useState } from "react";
import type { Bancada, SessaoDaBancada } from "../bancada/bancada";
import { NOME_DA_IA } from "../bancada/modelo";
import type { Entrega } from "../bancada/entrega";
import { useBancada } from "../casca/usar";

/** Entrega o pedido a uma sessão aberta (as `Telas` leem o terminal dela). */
type Entregar = (sessao: string, texto: string, demorou?: () => void) => Promise<Entrega>;

type Aba = "a-continuar" | "continuados" | "em-espera";
const ABAS: { id: Aba; rotulo: string }[] = [
  { id: "a-continuar", rotulo: "A continuar" },
  { id: "continuados", rotulo: "Continuados" },
  { id: "em-espera", rotulo: "Em espera" },
];
const MOTORES: Motor[] = ["claude", "codex", "agy"];

type ComLeia = PastaParaContinuar & { leia: Leia };
type Lista = Record<Aba, ComLeia[]>;
const VAZIA: Lista = { "a-continuar": [], continuados: [], "em-espera": [] };

/** As pastas dos brains, cada uma com o LEIA dela. */
async function lerLista(mao: Bancada["mao"]): Promise<Lista> {
  const arquivos = mao.arquivos.arquivos();
  const l = await listarParaContinuar(arquivos, [mao.arquivos.brain(), ...mao.arquivos.espacos()], mao.arquivos.home());
  const comLeia = (ps: PastaParaContinuar[]) => Promise.all(ps.map(async (p) => ({ ...p, leia: await lerLeiaDaPasta(arquivos, p.brain, p.caminho) })));
  const [aContinuar, continuados, emEspera] = await Promise.all([comLeia(l.aContinuar), comLeia(l.continuados), comLeia(l.emEspera)]);
  return { "a-continuar": aContinuar, continuados, "em-espera": emEspera };
}

function Cartao(p: { bancada: Bancada; pasta: ComLeia; aberta: (id: string) => void; entregar: Entregar; mudou: () => void }) {
  const mao = p.bancada.mao;
  const arquivos = mao.arquivos.arquivos();
  const { leia } = p.pasta;
  const [abrindo, setAbrindo] = useState(false);
  const [motor, setMotor] = useState<Motor>("claude");
  const [ocupado, setOcupado] = useState(false);
  const modelo = modeloDoLeia(leia, motor);
  const espera = oQueEspera(leia);

  const abrir = async () => {
    setOcupado(true);
    try {
      const escolha = { modelo: modelo?.modelo ?? null, esforco: modelo?.esforco ?? null };
      const ia = NOME_DA_IA[motor];
      let entrega: Entrega | null = null;
      let sessao: SessaoDaBancada | null = null;
      // A pasta só fica em continuados quando a CLI recebeu o pedido; sair do app espera a volta dela.
      const r = await p.bancada.acompanhar(abrirPasta(arquivos, {
        brain: p.pasta.brain,
        pasta: p.pasta.caminho,
        app: "Tenancy",
        cliExiste: async () => {
          const v = await mao.cli.versao(motor);
          return "codigo" in v && v.codigo === 0;
        },
        iniciar: async (prompt) => {
          const s = await p.bancada.abrir({
            programa: motor,
            pasta: p.pasta.brain,
            nome: nomeDe(p.pasta.caminho),
            escolha,
          });
          // Já com a origem: quem devolver a pasta durante a espera sabe que há uma sessão com ela.
          s.origem = `${p.pasta.brain}/continuar/continuados/${nomeDe(p.pasta.caminho)}`;
          sessao = s;
          p.aberta(s.id);
          entrega = await p.entregar(s.id, prompt, () =>
            p.bancada.recado(`O pedido entra sozinho quando o ${ia} mostrar a caixa livre. Se ele pergunta algo, responda na sessão.`, false),
          );
          if (entrega !== "entregue" && entrega !== "na-caixa") return false;
          if (entrega === "na-caixa") p.bancada.recado(`O pedido está na caixa do ${ia}: confira e aperte Enter.`, false);
          return true;
        },
      }));
      // O nome em continuados pode ter ganhado um " 2".
      if (sessao) (sessao as SessaoDaBancada).origem = r.abriu ? r.pasta : undefined;
      if (!r.abriu) {
        const texto = {
          "sem-prompt": "O prompt.txt desta pasta está vazio: nada para abrir.",
          "prompt-fora": "O prompt.txt desta pasta é um atalho para fora das notas: não abri nem li.",
          "prompt-grande": "O prompt.txt passa de 256 KB: abra a sessão e cole o que precisar.",
          "cli-ausente": `O ${NOME_DA_IA[motor]} não está instalado neste computador. A instalação assistida chega com as ferramentas.`,
          "nao-moveu": "A pasta não saiu de a-continuar: a sessão não abriu.",
          "sessao-falhou": `${
            entrega === "saiu"
              ? `O ${ia} fechou antes de receber o pedido.`
              : entrega === "sem-colar"
                ? `O ${ia} não aceitou a colagem: a sessão ficou aberta sem o pedido. Copie o prompt e cole nela.`
                : // A Bancada já disse por que não abriu.
                  p.bancada.recadoAtual?.erro
                  ? p.bancada.recadoAtual.texto
                  : "A sessão não abriu."
          } ${r.pasta === p.pasta.caminho ? "A pasta voltou para a-continuar." : "A pasta ficou em continuados: não consegui voltar com ela."}`,
        }[r.motivo!];
        p.bancada.recado(texto, true);
      }
    } finally {
      setOcupado(false);
      setAbrindo(false);
      p.mudou();
    }
  };

  const copiar = async () => {
    await mao.copiar(await copiarPrompt(arquivos, p.pasta.brain, p.pasta.caminho));
    p.bancada.recado("Prompt copiado. A pasta não saiu do lugar.", false);
  };
  const falhou = (e: unknown) => p.bancada.recado(`Não deu certo: ${e instanceof Error ? e.message : String(e)}.`, true);

  const voltar = async () => {
    const destino = await moverSemSobrescrever(arquivos, p.pasta.brain, p.pasta.caminho, `${p.pasta.brain}/continuar/a-continuar`);
    const aberta = p.bancada.abertas().find((s) => s.origem === p.pasta.caminho);
    p.bancada.recado(
      aberta
        ? `A sessão ${aberta.nome} segue aberta; a pasta voltou para a-continuar como ${nomeDe(destino)}.`
        : `A pasta voltou para a-continuar como ${nomeDe(destino)}.`,
      false,
    );
    p.mudou();
  };

  return (
    <article className="cartao-continuar" data-pasta={p.pasta.caminho}>
      <strong className="titulo">{p.pasta.nome}</strong>
      <p className="explica" data-regiao="onde-parou">
        {(p.pasta.ondeParou ?? ondeParou(leia)).join(" ")}
      </p>
      {espera.length ? (
        <ul className="espera" data-regiao="espera">
          {espera.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      ) : null}
      {p.pasta.estado === "a-continuar" ? (
        <p className="mono" data-regiao="modelo">
          {modelo ? `${NOME_DA_IA[motor]}: ${modelo.rotulo}${modelo.esforco ? ` · esforço ${modelo.esforco}` : ""}` : `${NOME_DA_IA[motor]}: padrão da CLI`}
        </p>
      ) : null}
      <div className="linha botoes">
        {p.pasta.estado === "a-continuar" ? (
          abrindo ? (
            <>
              <div className="segmentado" role="radiogroup" aria-label="Qual IA">
                {MOTORES.map((x) => (
                  <button key={x} type="button" role="radio" aria-checked={motor === x} className={motor === x ? "seg ativo" : "seg"} onClick={() => setMotor(x)}>
                    {NOME_DA_IA[x]}
                  </button>
                ))}
              </div>
              <button type="button" className="secundario" onClick={() => setAbrindo(false)}>
                Cancelar
              </button>
              <button type="button" className="primario" disabled={ocupado} onClick={() => void abrir()}>
                Abrir
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="secundario"
                onClick={() => void copiar().catch(falhou)}
              >
                Copiar prompt
              </button>
              <button
                type="button"
                className="primario"
                onClick={() => {
                  setMotor("claude");
                  setAbrindo(true);
                }}
              >
                Abrir…
              </button>
            </>
          )
        ) : p.pasta.estado === "continuados" ? (
          <button type="button" className="secundario" onClick={() => void voltar().catch(falhou)}>
            Voltar para a-continuar
          </button>
        ) : (
          <button
            type="button"
            className="secundario"
            onClick={() => void copiar().catch(falhou)}
          >
            Copiar prompt
          </button>
        )}
      </div>
    </article>
  );
}

export function ParaContinuar(p: { bancada: Bancada; aberta: (id: string) => void; entregar: Entregar }) {
  useBancada(p.bancada);
  const [aba, setAba] = useState<Aba>("a-continuar");
  const [volta, mudou] = useState(0);
  const [lista, setLista] = useState<Lista | null>(null);
  const mao = p.bancada.mao;
  // Lida ao abrir a página, depois de cada ação e quando a janela volta para a frente.
  useEffect(() => {
    let vivo = true;
    const ler = () =>
      void lerLista(mao).then(
        (l) => vivo && setLista(l),
        (e: unknown) => {
          if (!vivo) return;
          setLista(VAZIA);
          p.bancada.recado(`Não li a pasta continuar/: ${e instanceof Error ? e.message : String(e)}.`, true);
        },
      );
    ler();
    window.addEventListener("focus", ler);
    return () => {
      vivo = false;
      window.removeEventListener("focus", ler);
    };
  }, [mao, volta]);
  const daAba = lista?.[aba] ?? [];
  return (
    <div className="pagina para-continuar" data-pagina="para-continuar">
      <h1>Para continuar</h1>
      <p className="explica">continuar/ do brain: o prompt pronto para seguir numa sessão nova.</p>
      <div className="segmentado abas-largas" role="tablist" aria-label="Para continuar">
        {ABAS.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} aria-label={a.rotulo} className={aba === a.id ? "seg ativo" : "seg"} onClick={() => setAba(a.id)}>
            <span className="rotulo-reservado" data-rotulo={a.rotulo}>
              {a.rotulo}
            </span>
            <span className="contador">{lista?.[a.id].length ?? 0}</span>
          </button>
        ))}
      </div>
      {lista === null ? null : daAba.length === 0 ? (
        <div className="estado-da-tela" data-estado="vazio">
          <div className="estado-marca" aria-hidden="true" />
          <strong>{aba === "a-continuar" ? "Nada para continuar." : aba === "em-espera" ? "Nada em espera." : "Nada retomado ainda."}</strong>
          <p>{aba === "a-continuar" ? "Quando uma sessão para no meio, o prompt dela aparece aqui." : ""}</p>
          <div />
        </div>
      ) : (
        <div className="cartoes-continuar">
          {daAba.map((x) => (
            <Cartao key={x.caminho} bancada={p.bancada} pasta={x} aberta={p.aberta} entregar={p.entregar} mudou={() => mudou((n) => n + 1)} />
          ))}
        </div>
      )}
    </div>
  );
}
