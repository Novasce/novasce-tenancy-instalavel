// Para continuar (RC01, VL09): o prompt pronto para uma sessão nova, lido de
// continuar/ do brain, dos espaços e dos outros brains, na ordem do ORDEM.txt.
// Abrir move para continuados antes da CLI subir; copiar não move; em espera
// fica à parte, sem abrir. Toda gravação sai de um clique e tem Desfazer.
import {
  abrirPasta,
  ARQUIVO_DA_ORDEM,
  ARQUIVO_DA_RESPOSTA,
  arranjar,
  conferenciaFeita,
  copiarPrompt,
  desfazerGravacoes,
  desfazerMover,
  destravar,
  diasDesde,
  lerConferencias,
  lerLeiaDaPasta,
  lerOrdem,
  listarParaContinuar,
  modeloDoLeia,
  montarBrains,
  motivoDaEspera,
  moverSemSobrescrever,
  nomeDe,
  ondeParou,
  oQueEspera,
  partesDoNome,
  pedeResposta,
  resumir,
  sozinha,
  textoOuNada,
  venceu,
  voltarParaAEspera,
  type BlocoDaFila,
  type BrainDaFila,
  type Conferencia,
  type Leia,
  type Motor,
  type PastaParaContinuar,
} from "@novasce/pastas";
import { useCallback, useState } from "react";
import type { Bancada, SessaoDaBancada } from "../bancada/bancada";
import { NOME_DA_IA } from "../bancada/modelo";
import { Cabeca } from "../cara/Pagina";
import type { Entrega } from "../bancada/entrega";
import { EstadoDaTela } from "../casca/estado";
import { useBancada } from "../casca/usar";
import { agoraAqui, contar, diaCurto, FolhaDaResposta, lerAResposta, LinhaReservada, useLeitura, useUmaPorVez, type PastaDaResposta } from "./comum";
import "./cara.css";

/** Entrega o pedido a uma sessão aberta (as `Telas` leem o terminal dela). */
type Entregar = (sessao: string, texto: string, demorou?: () => void) => Promise<Entrega>;

type Aba = "a-continuar" | "continuados" | "em-espera";
const ABAS: { id: Aba; rotulo: string }[] = [
  { id: "a-continuar", rotulo: "A continuar" },
  { id: "continuados", rotulo: "Continuados" },
  { id: "em-espera", rotulo: "Em espera" },
];
const MOTORES: Motor[] = ["claude", "codex", "agy"];
/** Em espera há mais dias do que isto: a idade fica âmbar, para lembrar do fato que falta. */
const ESPERA_DEMAIS = 7;

interface Item extends PastaParaContinuar {
  leia: Leia;
  /** O pedido tem o bloco RESPOSTA DELE, ou já há uma resposta na pasta. */
  pedeResposta: boolean;
  resposta: string | null;
}
type ConferenciaDoBrain = Conferencia & { brain: string };
interface Fila {
  brains: BrainDaFila[];
  /** Mais de um brain com fila: aí o nome dele aparece. */
  comNome: boolean;
  abas: Record<Aba, Item[]>;
  blocos: (BlocoDaFila<Item> & { brain: string })[];
  conferencias: ConferenciaDoBrain[];
}

/** As pastas dos brains, cada uma com o LEIA dela, na ordem do ORDEM.txt de cada brain. */
async function lerFila(bancada: Bancada): Promise<Fila> {
  const mao = bancada.mao.arquivos;
  const arquivos = mao.arquivos();
  const brains = await montarBrains(arquivos, { brain: mao.brain(), espacos: mao.espacos(), home: mao.home() });
  const l = await listarParaContinuar(arquivos, brains.map((b) => b.pasta), mao.home());
  const completar = (ps: PastaParaContinuar[]) =>
    Promise.all(
      ps.map(async (p): Promise<Item> => {
        const ler = (nome: string) => (p.estado === "continuados" ? null : textoOuNada(arquivos, p.brain, `${p.caminho}/${nome}`));
        const [leia, prompt, resposta] = await Promise.all([lerLeiaDaPasta(arquivos, p.brain, p.caminho), ler("prompt.txt"), ler(ARQUIVO_DA_RESPOSTA)]);
        return { ...p, leia, resposta, pedeResposta: resposta !== null || pedeResposta(prompt ?? "") };
      }),
    );
  const [aContinuar, continuados, emEspera, ordens] = await Promise.all([
    completar(l.aContinuar),
    completar(l.continuados),
    completar(l.emEspera),
    Promise.all(l.brains.map(async (b) => (await textoOuNada(arquivos, b, `${b}/${ARQUIVO_DA_ORDEM}`)) ?? "")),
  ]);
  const agora = agoraAqui(bancada);
  const blocos = l.brains.flatMap((brain, i) => {
    const porNome = new Map(aContinuar.filter((p) => p.brain === brain).map((p) => [p.nome, p]));
    return arranjar([...porNome.keys()], lerOrdem(ordens[i])).map((b) => ({ grupo: b.grupo, itens: b.itens.map((n) => porNome.get(n)!), brain }));
  });
  const comFila = new Set([...aContinuar, ...continuados, ...emEspera].map((p) => p.brain));
  return {
    brains,
    comNome: comFila.size > 1,
    abas: { "a-continuar": aContinuar, continuados, "em-espera": emEspera },
    blocos,
    conferencias: l.brains.flatMap((brain, i) => lerConferencias(ordens[i], agora).map((c) => ({ ...c, brain }))),
  };
}

interface DaPagina {
  bancada: Bancada;
  aberta: (id: string) => void;
  entregar: Entregar;
  mudou: () => void;
  /** O nome do brain, quando há mais de um. */
  nomeDoBrain: (brain: string) => string | null;
  colar: (alvo: PastaDaResposta) => void;
}

function Cartao(p: DaPagina & { pasta: Item }) {
  const mao = p.bancada.mao;
  const arquivos = mao.arquivos.arquivos();
  const { leia, brain, estado } = p.pasta;
  const [abrindo, setAbrindo] = useState(false);
  const [motor, setMotor] = useState<Motor>("claude");
  const [ocupado, umaPorVez] = useUmaPorVez(p.bancada);
  const modelo = modeloDoLeia(leia, motor);
  const motivo = estado === "em-espera" ? motivoDaEspera(leia) : [];
  const espera = [...motivo, ...oQueEspera(leia).filter((e) => !motivo.includes(e))];
  const sozinhaPor = estado === "a-continuar" ? sozinha(leia) : null;
  const abertas = p.bancada.abertas().length;
  const dias = estado === "em-espera" ? diasDesde(partesDoNome(p.pasta.nome).data, agoraAqui(p.bancada).slice(0, 10)) : null;

  const abrir = async () => {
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
          "prompt-grande": "O pedido passa de 256 KB: abra a sessão e cole o que precisar.",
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
      setAbrindo(false);
      p.mudou();
    }
  };

  const copiar = async () => {
    await mao.copiar(await copiarPrompt(arquivos, brain, p.pasta.caminho));
    p.bancada.recado(p.pasta.resposta ? "Prompt copiado, com a resposta embaixo. A pasta não saiu do lugar." : "Prompt copiado. A pasta não saiu do lugar.", false);
  };

  const voltar = async () => {
    const destino = await moverSemSobrescrever(arquivos, brain, p.pasta.caminho, `${brain}/continuar/a-continuar`);
    const aberta = p.bancada.abertas().find((s) => s.origem === p.pasta.caminho);
    p.bancada.recado(
      aberta
        ? `A sessão ${aberta.nome} segue aberta; a pasta voltou para a-continuar como ${nomeDe(destino)}.`
        : `A pasta voltou para a-continuar como ${nomeDe(destino)}.`,
      false,
      async () => {
        await desfazerMover(arquivos, brain, destino, p.pasta.caminho);
        p.mudou();
        return "A pasta voltou para continuados.";
      },
    );
    p.mudou();
  };

  const soltar = async () => {
    const d = await destravar(arquivos, brain, p.pasta.caminho);
    p.bancada.recado(
      d.gravacao ? "A pasta foi para a fila, e a primeira linha do pedido aponta para lá." : "A pasta foi para a fila. A primeira linha do pedido não apontava para Em espera: o texto ficou como estava.",
      false,
      async () => {
        const inteiro = await voltarParaAEspera(arquivos, brain, d);
        p.mudou();
        return inteiro ? "A pasta voltou para Em espera." : "A pasta voltou para Em espera; o pedido foi mexido depois e ficou como está.";
      },
    );
    p.mudou();
  };

  const botao = (rotulo: string, fazer: () => Promise<unknown>, classe = "secundario") => (
    <button type="button" className={classe} disabled={ocupado} onClick={() => void umaPorVez(fazer)}>
      {rotulo}
    </button>
  );
  const nomeDoBrain = p.nomeDoBrain(brain);
  return (
    <article className="cartao-continuar" data-pasta={p.pasta.caminho}>
      <div className="topo-do-cartao">
        <strong className="titulo">{p.pasta.nome}</strong>
        {nomeDoBrain ? <span className="etiqueta">{nomeDoBrain}</span> : null}
        {dias !== null && dias > 0 ? (
          <span className={dias > ESPERA_DEMAIS ? "etiqueta ambar" : "etiqueta"} data-regiao="dias">
            há {contar(dias, "dia", "dias")}
          </span>
        ) : null}
      </div>
      <p className="explica" data-regiao="onde-parou">
        {(p.pasta.ondeParou ?? ondeParou(leia)).join(" ")}
      </p>
      {espera.length ? (
        <ul className="espera" data-regiao="espera">
          {espera.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      ) : null}
      {estado === "a-continuar" ? (
        <p className="mono uma-linha" data-regiao="modelo">
          {modelo ? `${NOME_DA_IA[motor]}: ${modelo.rotulo}${modelo.esforco ? `, esforço ${modelo.esforco}` : ""}` : `${NOME_DA_IA[motor]}: padrão da CLI`}
        </p>
      ) : null}
      {sozinhaPor ? (
        <p className={abrindo && abertas ? "linha-reservada alerta-texto" : "linha-reservada"} data-regiao="sozinha" title={sozinhaPor}>
          {abrindo && abertas ? `Há ${contar(abertas, "sessão aberta", "sessões abertas")}. ` : ""}Abrir sozinha: {sozinhaPor}
        </p>
      ) : null}
      <div className="linha botoes">
        {estado === "a-continuar" ? (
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
              {botao(sozinhaPor && abertas ? "Abrir assim mesmo" : "Abrir", abrir, "primario")}
            </>
          ) : (
            <>
              {botao("Copiar prompt", copiar)}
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
        ) : estado === "continuados" ? (
          botao("Voltar para a-continuar", voltar)
        ) : (
          <>
            {botao("Copiar prompt", copiar)}
            {botao("Destravou", soltar)}
          </>
        )}
        {p.pasta.pedeResposta && !abrindo ? (
          botao(p.pasta.resposta === null ? "Colar a resposta" : "Ver a resposta", async () => p.colar(await lerAResposta(arquivos, brain, p.pasta.caminho)))
        ) : null}
      </div>
    </article>
  );
}

function Conferir(p: { bancada: Bancada; conferencias: ConferenciaDoBrain[]; nomeDoBrain: DaPagina["nomeDoBrain"]; mudou: () => void }) {
  const [todas, setTodas] = useState(false);
  const [ocupado, umaPorVez] = useUmaPorVez(p.bancada);
  if (!p.conferencias.length) return null;
  const agora = agoraAqui(p.bancada);
  const vencidas = p.conferencias.filter((c) => venceu(c, agora));
  const outras = p.conferencias.filter((c) => !venceu(c, agora));
  const fiz = async (c: ConferenciaDoBrain) => {
    const arquivos = p.bancada.mao.arquivos.arquivos();
    const g = await conferenciaFeita(arquivos, c.brain, c.linha);
    p.mudou();
    if (!g) return p.bancada.recado("Essa conferência já tinha saído da ordem: outra sessão tirou ou mudou a linha.", false);
    p.bancada.recado("Conferência feita: a linha saiu da ordem.", false, async () => {
      const voltou = await desfazerGravacoes(arquivos, [g]);
      p.mudou();
      return voltou ? "A linha voltou para a ordem." : "A ordem mudou depois, porque outra sessão gravou nela: ficou como está.";
    });
  };
  const quando = (c: Conferencia) => (c.vence === null ? "sem data" : c.vence === "já" ? "já" : `${diaCurto(c.vence)}${c.vence.endsWith("T00:00") ? "" : ` às ${c.vence.slice(11).replace(":00", "h").replace(":", "h")}`}`);
  const linha = (c: ConferenciaDoBrain, i: number) => (
    <li key={`${c.brain}
${c.linha}
${i}`} className="linha-da-fila" data-conferir={c.linha}>
      <span className={venceu(c, agora) ? "quando alerta-texto" : "quando"}>{quando(c)}</span>
      <span className="uma-linha" title={c.linha}>
        {c.oQue}
      </span>
      {p.nomeDoBrain(c.brain) ? <span className="etiqueta">{p.nomeDoBrain(c.brain)}</span> : null}
      <button type="button" className="secundario" disabled={ocupado} onClick={() => void umaPorVez(() => fiz(c))}>
        Fiz
      </button>
    </li>
  );
  return (
    <section className="parte-da-fila" data-regiao="conferir" aria-label="Para conferir">
      <h2>Para conferir</h2>
      {vencidas.length ? <ul className="linhas-da-fila">{vencidas.map(linha)}</ul> : <p className="explica">Nada vencido agora.</p>}
      {outras.length ? (
        <button type="button" className="link" aria-expanded={todas} onClick={() => setTodas(!todas)}>
          Mais adiante e sem data ({outras.length})
        </button>
      ) : null}
      {todas && outras.length ? <ul className="linhas-da-fila">{outras.map(linha)}</ul> : null}
    </section>
  );
}

/** A fila numa olhada: a próxima inteira, e o resto numa linha por grupo que abre ali mesmo. */
function Olhada(p: DaPagina & { fila: Fila }) {
  const [abertos, setAbertos] = useState<string[]>([]);
  const { destaque } = resumir(p.fila.blocos, (i) => i.podeAbrir);
  const depois = p.fila.blocos.map((b, i) => ({ ...b, chave: `${b.brain}
${b.grupo ?? ""}
${i}`, itens: b.itens.filter((x) => x !== destaque) })).filter((b) => b.itens.length);
  if (!destaque) return null;
  return (
    <>
      <section className="parte-da-fila" aria-label="A próxima">
        <h2>A próxima</h2>
        <Cartao {...p} pasta={destaque} key={destaque.caminho} />
      </section>
      {depois.length && p.fila.blocos.every((b) => b.grupo === null) ? (
        // Sem nenhum grupo no ORDEM.txt, não há o que recolher.
        <section className="parte-da-fila" aria-label="Depois">
          <h2>Depois</h2>
          <div className="cartoes-continuar">
            {depois.flatMap((b) => b.itens).map((x) => (
              <Cartao key={x.caminho} {...p} pasta={x} />
            ))}
          </div>
        </section>
      ) : depois.length ? (
        <section className="parte-da-fila" aria-label="Depois, por grupo">
          <h2>Depois, por grupo</h2>
          <ul className="linhas-da-fila">
            {depois.map((b) => {
              const aberto = abertos.includes(b.chave);
              const nome = b.grupo ?? "Sem grupo";
              const doBrain = p.nomeDoBrain(b.brain);
              return (
                <li key={b.chave}>
                  <button
                    type="button"
                    className="linha-da-fila grupo-da-fila"
                    aria-expanded={aberto}
                    aria-label={`${nome}${doBrain ? `, ${doBrain}` : ""}: ${contar(b.itens.length, "pasta", "pastas")}`}
                    data-grupo={nome}
                    onClick={() => setAbertos(aberto ? abertos.filter((x) => x !== b.chave) : [...abertos, b.chave])}
                  >
                    <span className="seta" aria-hidden="true" />
                    <strong className="uma-linha">{nome}</strong>
                    <span className="uma-linha explica" title={b.itens[0].nome}>
                      {b.itens[0].nome}
                    </span>
                    <span className="mais">{b.itens.length > 1 ? `+${b.itens.length - 1}` : ""}</span>
                    {doBrain ? <span className="etiqueta">{doBrain}</span> : null}
                  </button>
                  {aberto ? (
                    <div className="cartoes-continuar">
                      {b.itens.map((x) => (
                        <Cartao key={x.caminho} {...p} pasta={x} />
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}

const VAZIO: Record<Aba, [string, string]> = {
  "a-continuar": ["Nada para continuar.", "Quando uma sessão para no meio, o pedido dela aparece aqui."],
  "em-espera": ["Nada em espera.", "O que depende de um fato, de uma data ou de uma decisão aparece aqui."],
  continuados: ["Nada retomado ainda.", "As pastas que já abriram uma sessão ficam aqui."],
};

export function ParaContinuar(p: { bancada: Bancada; aberta: (id: string) => void; entregar: Entregar; semRelogio?: boolean; nova?: boolean }) {
  useBancada(p.bancada);
  const [aba, setAba] = useState<Aba>("a-continuar");
  const [colando, setColando] = useState<PastaDaResposta | null>(null);
  const ler = useCallback(() => lerFila(p.bancada), [p.bancada]);
  const [leitura, reler] = useLeitura(ler, p.semRelogio);
  const fila = leitura.fase === "pronta" ? leitura.valor : null;
  const daAba = fila?.abas[aba] ?? [];
  const daPagina: DaPagina = {
    bancada: p.bancada,
    aberta: p.aberta,
    entregar: p.entregar,
    mudou: reler,
    nomeDoBrain: (brain) => (fila?.comNome ? (fila.brains.find((b) => b.pasta === brain)?.nome ?? nomeDe(brain)) : null),
    colar: setColando,
  };
  return (
    <div className={p.nova ? "pagina da-fila para-continuar cara cn-pagina" : "pagina da-fila para-continuar"} data-pagina="para-continuar">
      {p.nova ? (
        <Cabeca titulo="O que dá para continuar" lendo={leitura.fase === "carregando"} />
      ) : (
        <>
          <h1>Para continuar</h1>
          <p className="explica">O pedido pronto para seguir numa sessão nova, na ordem das suas notas.</p>
        </>
      )}
      <div className="segmentado abas-largas" role="tablist" aria-label="Para continuar">
        {ABAS.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} aria-label={a.rotulo} className={aba === a.id ? "seg ativo" : "seg"} onClick={() => setAba(a.id)}>
            <span className="rotulo-reservado" data-rotulo={a.rotulo}>
              {a.rotulo}
            </span>
            <span className={fila ? "contador" : "contador sem-leitura"}>{fila?.abas[a.id].length ?? 0}</span>
          </button>
        ))}
      </div>
      <LinhaReservada regiao="releitura" alerta>
        {leitura.fase === "pronta" && leitura.falhou ? `Não consegui ler de novo: ${leitura.falhou}. A lista é a de antes.` : ""}
      </LinhaReservada>
      <div className="corpo-da-fila" data-regiao="corpo-da-fila">
        {leitura.fase === "carregando" ? (
          <EstadoDaTela estado="carregando" titulo="Lendo as pastas…" texto="" />
        ) : leitura.fase === "erro" ? (
          <EstadoDaTela estado="erro" titulo="Não li a pasta continuar." texto={leitura.motivo} acao={{ rotulo: "Tentar de novo", fazer: reler }} />
        ) : (
          <>
            {aba === "a-continuar" ? <Conferir bancada={p.bancada} conferencias={leitura.valor.conferencias} nomeDoBrain={daPagina.nomeDoBrain} mudou={reler} /> : null}
            {daAba.length === 0 ? (
              <EstadoDaTela estado="vazio" titulo={VAZIO[aba][0]} texto={VAZIO[aba][1]} />
            ) : aba === "a-continuar" ? (
              <Olhada {...daPagina} fila={leitura.valor} />
            ) : (
              <div className="cartoes-continuar">
                {daAba.map((x) => (
                  <Cartao key={x.caminho} {...daPagina} pasta={x} />
                ))}
              </div>
            )}
            {p.nova && aba === "a-continuar" && daAba.length ? <p className="cn-rodape">Cada pedido já está pronto para seguir numa sessão nova, na ordem das suas notas.</p> : null}
          </>
        )}
      </div>
      {colando ? (
        <FolhaDaResposta bancada={p.bancada} alvo={colando} destino="Vai embaixo do pedido quando você copiar ou abrir a sessão. O prompt.txt não muda." fechar={() => setColando(null)} mudou={reler} />
      ) : null}
    </div>
  );
}
