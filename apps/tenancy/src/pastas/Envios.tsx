// Envios: o que precisa sair para alguém, em três estados. O app não manda
// mensagem a ninguém: copia o texto, abre a pasta e, no "Enviei" da pessoa,
// grava o dia e move a pasta. Toda gravação sai de um clique e tem Desfazer.
import {
  blocosDaMensagem,
  cobrar,
  desfazerDia,
  desfazerEnviei,
  desfazerMover,
  diasDesde,
  diasUteis,
  enviei,
  fecharEnvio,
  informarDia,
  lembrete,
  listarEnvios,
  montarBrains,
  nomeDe,
  paiDe,
  textoOuNada,
  type BrainDaFila,
  type Envio,
  type EstadoDoEnvio,
  type ListaDeEnvios,
} from "@novasce/pastas";
import { useCallback, useState } from "react";
import type { Bancada } from "../bancada/bancada";
import { EstadoDaTela } from "../casca/estado";
import { useBancada } from "../casca/usar";
import { agoraAqui, contar, diaCurto, FolhaDaResposta, lerAResposta, LinhaReservada, useLeitura, useUmaPorVez, type PastaDaResposta } from "./comum";
import "./cara.css";

const ABAS: { id: EstadoDoEnvio; rotulo: string }[] = [
  { id: "a-enviar", rotulo: "Para enviar" },
  { id: "aguardando-resposta", rotulo: "Aguardando" },
  { id: "enviados", rotulo: "Enviados" },
];
const VAZIO: Record<EstadoDoEnvio, [string, string]> = {
  "a-enviar": ["Nada para enviar.", "Quando uma sessão prepara uma mensagem para alguém, ela aparece aqui."],
  "aguardando-resposta": ["Ninguém para responder.", "O que saiu e espera volta fica aqui, com os dias desde o envio."],
  enviados: ["Nada enviado ainda.", "O que fechou, com resposta ou sem ela, fica aqui."],
};

interface Lida {
  brains: BrainDaFila[];
  lista: ListaDeEnvios;
  comNome: boolean;
}

const brainDe = (e: Envio) => paiDe(paiDe(paiDe(e.caminho)));

async function lerEnvios(bancada: Bancada): Promise<Lida> {
  const mao = bancada.mao.arquivos;
  const arquivos = mao.arquivos();
  const brains = await montarBrains(arquivos, { brain: mao.brain(), espacos: mao.espacos(), home: mao.home() });
  const lista = await listarEnvios(arquivos, brains.map((b) => b.pasta));
  const comEnvio = new Set(ABAS.flatMap((a) => lista[a.id].map(brainDe)));
  return { brains, lista, comNome: comEnvio.size > 1 };
}

const saiu = (dias: number) => (dias < 1 ? "Saiu hoje" : dias === 1 ? "Saiu ontem" : `Saiu há ${dias} dias`);

function Cartao(p: { bancada: Bancada; envio: Envio; prazo: number; nomeDoBrain: string | null; mudou: () => void; colar: (a: PastaDaResposta) => void }) {
  const { envio: e, bancada } = p;
  const mao = bancada.mao;
  const arquivos = mao.arquivos.arquivos();
  const brain = brainDe(e);
  const hoje = agoraAqui(bancada).slice(0, 10);
  const [pergunta, setPergunta] = useState(false);
  const [dia, setDia] = useState<string | null>(null);
  const [blocos, setBlocos] = useState<{ titulo: string; texto: string }[] | null>(null);
  const [ocupado, umaPorVez] = useUmaPorVez(bancada);
  const aguardando = e.estado === "aguardando-resposta";
  const uteis = e.enviadaEm ? diasUteis(e.enviadaEm, hoje) : null;
  const pedeCobranca = cobrar(e.estado, e.enviadaEm, hoje, p.prazo);

  const copiarTexto = async (texto: string) => {
    await mao.copiar(texto);
    setBlocos(null);
    bancada.recado("Mensagem copiada. Copiar não move nada: quando sair, é o seu Enviei.", false);
  };
  const copiar = async () => {
    // Lida na hora do clique: o texto pode ter mudado desde a lista.
    const texto = await textoOuNada(arquivos, brain, `${e.caminho}/mensagem.txt`);
    if (!texto?.trim()) throw new Error("o mensagem.txt está vazio ou saiu do lugar");
    const partes = blocosDaMensagem(texto);
    if (partes.length > 1) setBlocos(partes);
    else await copiarTexto(partes[0].texto);
  };
  const marcar = async (resposta?: boolean) => {
    const r = await enviei(arquivos, e.caminho, hoje, resposta);
    if (r.pergunta) return setPergunta(true);
    const onde = nomeDe(paiDe(r.pasta)) === "enviados" ? "Enviados" : "Aguardando";
    bancada.recado(r.gravouAData ? `Foi para ${onde}, com a data de hoje.` : `Foi para ${onde}. A data que já estava na pasta ficou.`, false, async () => {
      await desfazerEnviei(arquivos, e.caminho, r);
      p.mudou();
      return "O envio voltou para Para enviar.";
    });
    p.mudou();
  };
  const fechar = async (recado: string) => {
    const destino = await fecharEnvio(arquivos, e.caminho);
    bancada.recado(recado, false, async () => {
      await desfazerMover(arquivos, brain, destino, e.caminho);
      p.mudou();
      return "O envio voltou para Aguardando.";
    });
    p.mudou();
  };
  const gravarDia = async () => {
    const escolhido = dia ?? "";
    const r = await informarDia(arquivos, e.caminho, escolhido, hoje);
    if ("recusa" in r) throw new Error(r.recusa);
    setDia(null);
    bancada.recado(`Dia do envio gravado: ${diaCurto(escolhido)}.`, false, async () => {
      const voltou = await desfazerDia(arquivos, r.gravou, escolhido);
      p.mudou();
      return voltou ? "O dia do envio saiu." : "O dia mudou depois: ficou como está.";
    });
    p.mudou();
  };

  const botao = (rotulo: string, fazer: () => Promise<unknown>, classe = "secundario") => (
    <button type="button" className={classe} disabled={ocupado} onClick={() => void umaPorVez(fazer)}>
      {rotulo}
    </button>
  );
  const abrirPasta = botao("Abrir a pasta", () => mao.abrirPasta(brain, e.caminho));
  const detalhe = [
    e.paraQuem ? `Para ${e.paraQuem}` : null,
    e.porOnde ? `por ${e.porOnde}` : null,
    e.anexos.length ? `${contar(e.anexos.length, "anexo", "anexos")}: ${e.anexos.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join(", ");
  const dias = diasDesde(e.enviadaEm, hoje);
  const situacao = e.estado === "a-enviar" ? (e.volta.length ? `Precisa voltar: ${e.volta.join(" ")}` : "") : dias === null ? "" : `${saiu(dias)}, em ${diaCurto(e.enviadaEm!)}.`;
  return (
    <article className="cartao-continuar" data-envio={e.caminho}>
      <div className="topo-do-cartao">
        <strong className="titulo">{e.pessoa}</strong>
        <span className="uma-linha" title={e.assunto ?? undefined}>
          {e.assunto}
        </span>
        {e.temResposta ? <span className="etiqueta">Com resposta</span> : null}
        {p.nomeDoBrain ? <span className="etiqueta">{p.nomeDoBrain}</span> : null}
      </div>
      <p className="linha-reservada" data-regiao="detalhe" title={detalhe}>
        {detalhe}
      </p>
      {aguardando ? (
        <div className="linha" data-regiao="cobrar">
          {dia !== null ? (
            <>
              <input type="date" className="campo" aria-label="O dia em que saiu" max={hoje} value={dia} onChange={(x) => setDia(x.target.value)} />
              <button type="button" className="secundario" onClick={() => setDia(null)}>
                Cancelar
              </button>
              {botao("Gravar o dia", gravarDia, "primario")}
            </>
          ) : e.enviadaEm === null ? (
            <>
              <span className="uma-linha alerta-texto">{e.dataIlegivel ? "O enviado-em.txt não diz um dia: corrija o arquivo na pasta." : "Sem a data do envio, o Cobrar? não conta os dias."}</span>
              {e.dataIlegivel ? null : (
                <button type="button" className="secundario" onClick={() => setDia("")}>
                  Informar o dia
                </button>
              )}
            </>
          ) : pedeCobranca ? (
            <>
              <strong className="alerta-texto">Cobrar?</strong>
              <span className="uma-linha explica" title={lembrete(e.pessoa, e.enviadaEm)}>
                {situacao} {lembrete(e.pessoa, e.enviadaEm)}
              </span>
              {botao("Copiar lembrete", async () => {
                await mao.copiar(lembrete(e.pessoa, e.enviadaEm));
                bancada.recado("Lembrete copiado. O app não manda nada: cole na conversa.", false);
              })}
            </>
          ) : (
            <span className="uma-linha explica">
              {situacao} Cobrar? em {contar(p.prazo - (uteis ?? 0), "dia útil", "dias úteis")}.
            </span>
          )}
        </div>
      ) : (
        <p className="linha-reservada" data-regiao="situacao" title={situacao}>
          {situacao}
        </p>
      )}
      <div className="linha botoes">
        {blocos ? (
          <>
            <select
              className="campo"
              aria-label="Qual mensagem copiar"
              value=""
              onChange={(x) => {
                const b = blocos[Number(x.target.value)];
                void umaPorVez(() => copiarTexto(b.texto));
              }}
            >
              <option value="" disabled>
                Qual das {blocos.length} mensagens copiar?
              </option>
              {blocos.map((b, i) => (
                <option key={i} value={i}>
                  {b.titulo.replace(/\s*[\u00b7\u2013\u2014]\s*/g, ", ")}
                </option>
              ))}
            </select>
            <button type="button" className="secundario" onClick={() => setBlocos(null)}>
              Cancelar
            </button>
          </>
        ) : pergunta ? (
          <>
            <strong>Espera resposta?</strong>
            <button type="button" className="secundario" onClick={() => setPergunta(false)}>
              Cancelar
            </button>
            {botao("Não espera", () => marcar(false))}
            {botao("Espera", () => marcar(true), "primario")}
          </>
        ) : (
          <>
            {abrirPasta}
            {e.temMensagem && e.estado === "a-enviar" ? botao("Copiar mensagem", copiar) : null}
            {e.estado === "a-enviar" ? botao("Enviei", () => marcar(), "primario") : null}
            {aguardando || e.temResposta
              ? botao(e.temResposta ? "Ver a resposta" : "Colar a resposta", async () => p.colar(await lerAResposta(arquivos, brain, e.caminho)))
              : null}
            {aguardando ? botao("Encerrar sem resposta", () => fechar("Encerrado sem resposta: foi para Enviados.")) : null}
            {aguardando ? botao("Respondeu", () => fechar("Respondeu: foi para Enviados."), "primario") : null}
          </>
        )}
      </div>
    </article>
  );
}

interface DaPagina {
  bancada: Bancada;
  prazo: number;
  mudarPrazo: (dias: number) => void;
}

/** A leitura das pastas e os números de cada estado. Desligada, não lê nada. */
export function useEnvios(p: { bancada: Bancada; prazo: number; semRelogio?: boolean; ligada?: boolean }) {
  useBancada(p.bancada);
  const { bancada, ligada = true } = p;
  const ler = useCallback(() => lerEnvios(bancada), [bancada]);
  const [leitura, reler] = useLeitura(ligada ? ler : null, p.semRelogio);
  const lida = leitura.fase === "pronta" ? leitura.valor : null;
  const hoje = agoraAqui(bancada).slice(0, 10);
  const quantos = (id: EstadoDoEnvio) => (!lida ? 0 : id === "enviados" ? lida.lista.quantosEnviados : lida.lista[id].length);
  const paraCobrar = lida?.lista["aguardando-resposta"].filter((e) => cobrar(e.estado, e.enviadaEm, hoje, p.prazo)).length ?? 0;
  return { leitura, reler, lida, quantos, paraCobrar };
}

export function Envios(p: DaPagina & { semRelogio?: boolean }) {
  const envios = useEnvios(p);
  return (
    <div className="pagina da-fila envios" data-pagina="envios">
      <h1>Envios</h1>
      <p className="explica">O que precisa sair para alguém. O app copia e guarda; quem manda é você.</p>
      <ListaDosEnvios {...p} envios={envios} />
    </div>
  );
}

/** Os três estados e os envios de cada um: o mesmo nas duas caras. */
export function ListaDosEnvios(p: DaPagina & { envios: ReturnType<typeof useEnvios>; nova?: boolean }) {
  const { leitura, reler, lida, quantos, paraCobrar } = p.envios;
  const [aba, setAba] = useState<EstadoDoEnvio>("a-enviar");
  const [colando, setColando] = useState<PastaDaResposta | null>(null);
  const daAba = lida?.lista[aba] ?? [];
  return (
    <>
      <div className="segmentado abas-largas" role="tablist" aria-label={p.nova ? "Quais envios" : "Envios"}>
        {ABAS.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} aria-label={a.rotulo} className={aba === a.id ? "seg ativo" : "seg"} onClick={() => setAba(a.id)}>
            <span className="rotulo-reservado" data-rotulo={a.rotulo}>
              {a.rotulo}
            </span>
            <span className={!lida ? "contador sem-leitura" : a.id === "aguardando-resposta" && paraCobrar ? "contador ambar" : "contador"}>{quantos(a.id)}</span>
          </button>
        ))}
      </div>
      {leitura.fase === "pronta" && leitura.falhou ? (
        <LinhaReservada regiao="releitura" alerta>{`Não consegui ler de novo: ${leitura.falhou}. A lista é a de antes.`}</LinhaReservada>
      ) : aba === "aguardando-resposta" ? (
        <div className="linha-reservada prazo" data-regiao="prazo">
          Cobrar depois de
          <button type="button" className="secundario" aria-label="Menos um dia" disabled={p.prazo <= 1} onClick={() => p.mudarPrazo(p.prazo - 1)}>
            −
          </button>
          <strong>{p.prazo}</strong>
          <button type="button" className="secundario" aria-label="Mais um dia" disabled={p.prazo >= 10} onClick={() => p.mudarPrazo(p.prazo + 1)}>
            +
          </button>
          {p.prazo === 1 ? "dia útil" : "dias úteis"}
        </div>
      ) : (
        <LinhaReservada regiao="releitura">{aba === "enviados" && lida && daAba.length < lida.lista.quantosEnviados ? `Os ${daAba.length} mais novos de ${lida.lista.quantosEnviados}.` : ""}</LinhaReservada>
      )}
      <div className="corpo-da-fila" data-regiao="corpo-da-fila">
        {leitura.fase === "carregando" ? (
          <EstadoDaTela estado="carregando" titulo="Lendo as pastas…" texto="" />
        ) : leitura.fase === "erro" ? (
          <EstadoDaTela estado="erro" titulo="Não li a pasta envios." texto={leitura.motivo} acao={{ rotulo: "Tentar de novo", fazer: reler }} />
        ) : daAba.length === 0 ? (
          <EstadoDaTela estado="vazio" titulo={VAZIO[aba][0]} texto={VAZIO[aba][1]} />
        ) : (
          <div className="cartoes-continuar">
            {daAba.map((e) => (
              <Cartao
                key={e.caminho}
                bancada={p.bancada}
                envio={e}
                prazo={p.prazo}
                nomeDoBrain={leitura.valor.comNome ? (leitura.valor.brains.find((b) => b.pasta === brainDe(e))?.nome ?? null) : null}
                mudou={reler}
                colar={setColando}
              />
            ))}
          </div>
        )}
        {p.nova && lida ? <p className="cn-rodape">Nada sai sozinho: o app copia e guarda, e quem manda é você.</p> : null}
      </div>
      {colando ? <FolhaDaResposta bancada={p.bancada} alvo={colando} destino="Fica no resposta.txt desta pasta. Fechar o envio é o seu Respondeu." fechar={() => setColando(null)} mudou={reler} /> : null}
    </>
  );
}
