// Dentro da sessão, na cara nova: o jeito dela, a vista só com as falas e a folha
// Desta sessão. O terminal é o mesmo e fica por baixo, do mesmo tamanho: nada aqui
// fala com a CLI, a não ser a tecla do jeito, no clique da pessoa.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { linhaDasEtapas, paragrafos, separarFalas, ultimaFala, type Jeito, type Trecho } from "@novasce/sessoes";
import { nomeDaPasta, viva, type Bancada, type SessaoDaBancada } from "./bancada";
import { oQueDeixou, quantasDeixou, type OQueDeixou } from "./deixou";
import { ehMotor } from "./modelo";
import { detalheDaSessao } from "./lista/ListaDeSessoes";
import { Ponto } from "./Ponto";
import { todasAsLinhas, ultimasLinhas } from "./tela";
import { Faixa } from "./faixas";
import { ONDE_FICOU_O_ESCRITO, type ComoTrocar, type Telas, type TrocaDoJeito } from "./telas";

const NOME_DO_JEITO: Record<Jeito, string> = {
  antes: "Pergunta antes",
  segue: "Segue sozinha",
  auto: "A IA decide",
  "so-planeja": "Só planeja",
  "so-o-liberado": "Só faz o liberado",
  "nunca-pergunta": "Não pergunta nada",
};

const AGORA_ELA: Record<"antes" | "segue", string> = {
  antes: "pergunta antes de mudar um arquivo.",
  segue: "muda os arquivos da pasta sem perguntar. Os outros comandos seguem as regras dela.",
};

const SEM_CONFIRMAR = {
  "nao-le": "O jeito não aparece na tela desta sessão, e sem ler o app não troca. No terminal dela, Shift+Tab troca.",
  "nao-mostra": "A tela desta sessão não basta para confirmar a troca, e sem confirmar o app não troca. No terminal dela, Shift+Tab troca.",
};

function porqueNaoTrocou(r: Extract<TrocaDoJeito, { trocou: false }>): string {
  if (r.porque === "ocupada") return "A sessão está ocupada. Troque o jeito quando ela parar.";
  if (r.porque === "nao-le" || r.porque === "nao-mostra") return SEM_CONFIRMAR[r.porque];
  if (r.porque === "sem-marca") return "A sessão parou de mostrar o modo no meio da troca, e o app parou também. Ela pode estar num modo que não pergunta. Troque com Shift+Tab no terminal dela, ou feche e abra de novo.";
  return `A troca não se confirmou. ${r.agora ? `A sessão está em: ${NOME_DO_JEITO[r.agora]}.` : "A sessão não mostra o jeito em que está."} Confira no terminal.`;
}

async function trocarOJeito(bancada: Bancada, telas: Telas, s: SessaoDaBancada, para: "antes" | "segue"): Promise<void> {
  const r = await telas.mudarJeito(s.id, para);
  if (r.trocou) bancada.recado(`${s.nome} agora ${AGORA_ELA[para]}`, false);
  else bancada.recado([porqueNaoTrocou(r), r.escrito && ONDE_FICOU_O_ESCRITO[r.escrito]].filter(Boolean).join(" "), true);
}

/** O que a pessoa escreveu durante uma troca que falhou, e que não deu para devolver à caixa. */
export function FaixaDoEscrito(p: { bancada: Bancada; telas: Telas; s: SessaoDaBancada }) {
  const { bancada, telas, s } = p;
  const texto = telas.escrito(s.id);
  if (!texto) return null;
  const porNaCaixa = () => {
    if (!telas.porOEscritoNaCaixa(s.id)) return bancada.recado("A caixa da sessão não está livre. O que você escreveu continua aqui.", true);
    if (s.terminal) telas.painel(s.terminal.id)?.focus();
  };
  const copiar = () =>
    bancada.mao.copiar(texto).then(
      () => bancada.recado("O que você escreveu foi copiado.", false),
      () => bancada.recado("Não deu para copiar: o sistema não deixou. Tente de novo.", true),
    );
  return (
    <Faixa
      rotulo="não enviado"
      texto={texto}
      regiao="nao-enviado"
      botoes={[
        { rotulo: "pôr na caixa", fazer: porNaCaixa },
        { rotulo: "copiar", fazer: copiar },
        { rotulo: "apagar", fazer: () => telas.esquecerOEscrito(s.id) },
      ]}
    />
  );
}

/** Ao lado dos botões: o modo que não é nenhum dos dois e, quando eles não têm como valer, o porquê e o outro caminho. */
function aoLadoDoJeito(como: ComoTrocar, jeito: Jeito | null | undefined): ReactNode {
  if (como === "trocando") return "Trocando";
  const outro = jeito && jeito !== "antes" && jeito !== "segue" ? NOME_DO_JEITO[jeito] : "";
  if (como === "nao-le" || como === "nao-mostra") {
    // Na janela estreita só cabem o modo e o caminho; o porquê inteiro está no título.
    return (
      <>
        {como === "nao-le" ? "Ela não diz o jeito. " : outro && `${outro}. `}
        <span className="na-larga">{como === "nao-le" ? "Use " : "Aqui a troca não se confirma. Use "}</span>
        Shift+Tab no terminal.
      </>
    );
  }
  return jeito === null ? "O jeito não aparece agora" : outro;
}

function EscolhaDoJeito(p: { bancada: Bancada; telas: Telas; s: SessaoDaBancada }) {
  const como = p.telas.comoTrocar(p.s.id);
  const jeito = p.telas.jeito(p.s.id);
  const aoLado = aoLadoDoJeito(como, jeito);
  const semConfirmar = como === "nao-le" || como === "nao-mostra" ? SEM_CONFIRMAR[como] : undefined;
  return (
    <div className="jeito" role="group" aria-label="O jeito da sessão" aria-describedby="ao-lado-do-jeito" data-jeito={jeito ?? undefined} data-como={como}>
      {(["antes", "segue"] as const).map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={jeito === k}
          disabled={como !== "pode"}
          title={semConfirmar ?? (como === "pode" ? undefined : "Troque quando a sessão estiver parada e com a caixa vazia")}
          onClick={() => jeito !== k && void trocarOJeito(p.bancada, p.telas, p.s, k)}
        >
          {NOME_DO_JEITO[k]}
        </button>
      ))}
      <span className="outro-jeito" id="ao-lado-do-jeito" title={semConfirmar ?? (typeof aoLado === "string" ? aoLado : undefined)}>
        {aoLado}
      </span>
    </div>
  );
}

export function CabecaDeDentro(p: { bancada: Bancada; telas: Telas; s: SessaoDaBancada; deixou: OQueDeixou | null; folha: boolean; abrirFolha: () => void; dividir: () => void }) {
  const { s, bancada, telas } = p;
  const soFalas = telas.soAsFalas(s.id);
  const quantas = quantasDeixou(p.deixou);
  const detalhe = detalheDaSessao(s, bancada.agora());
  return (
    <header className="cabeca-de-dentro" data-regiao="cabeca-da-sessao">
      <div className="linha-do-nome">
        <Ponto estado={s.terminal || s.estado === "encerrando" ? s.estado : "encerrada"} />
        <strong className="nome">{s.nome}</strong>
        <span className="detalhe">{detalhe === s.nome ? "" : detalhe}</span>
        <button type="button" className="icone-texto" disabled={!s.terminal || !!s.extra} onClick={p.dividir}>
          Dividir o painel
        </button>
        <button type="button" className="icone-texto" disabled={!viva(s) || s.estado === "encerrando"} onClick={() => void bancada.fechar(s.id)}>
          Fechar a sessão
        </button>
      </div>
      <div className="linha-das-vistas">
        {s.programa === "claude" ? <EscolhaDoJeito bancada={bancada} telas={telas} s={s} /> : <span className="espaco-flex" />}
        {ehMotor(s.programa) ? (
          <button type="button" className="vista" data-regiao="ver-so-as-falas" aria-pressed={soFalas} disabled={!s.terminal} onClick={() => telas.verSoAsFalas(s.id, !soFalas)}>
            Ver só as falas
          </button>
        ) : null}
        <button type="button" className="vista" data-regiao="desta-sessao" aria-expanded={p.folha} aria-label={quantas ? `Desta sessão, ${quantas}` : "Desta sessão"} onClick={p.abrirFolha}>
          Desta sessão <span className="quantas">{quantas || ""}</span>
        </button>
      </div>
    </header>
  );
}

const LER_AS_FALAS_MS = 700;

interface Lida {
  trechos: Trecho[];
  colunas: number;
  telaCheia: boolean;
}

function lerFalas(telas: Telas, terminalId: string): Lida | null {
  const t = telas.painel(terminalId);
  return t ? { trechos: separarFalas(todasAsLinhas(t)), colunas: t.cols, telaCheia: t.buffer.active.type === "alternate" } : null;
}

export function SoAsFalas(p: { telas: Telas; s: SessaoDaBancada; terminalId: string }) {
  const [lida, setLida] = useState<Lida | null>(() => lerFalas(p.telas, p.terminalId));
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const caixa = useRef<HTMLDivElement>(null);
  const noFim = useRef(true);
  const assinatura = useRef("");

  useEffect(() => {
    const ler = () => {
      const t = p.telas.painel(p.terminalId);
      if (!t) return;
      // Ler dez mil linhas só quando a tela andou.
      const agora = `${t.cols} ${t.buffer.active.length} ${ultimasLinhas(t, 120)}`;
      if (agora === assinatura.current) return;
      assinatura.current = agora;
      setLida(lerFalas(p.telas, p.terminalId));
    };
    ler();
    const relogio = setInterval(ler, LER_AS_FALAS_MS);
    const fora = p.telas.ouvir(ler);
    // O teclado sai do terminal escondido: ninguém escreve onde não vê.
    caixa.current?.focus({ preventScroll: true });
    return () => {
      clearInterval(relogio);
      fora();
      p.telas.painel(p.terminalId)?.focus();
    };
  }, [p.telas, p.terminalId]);

  useEffect(() => {
    if (noFim.current && caixa.current) caixa.current.scrollTop = caixa.current.scrollHeight;
  }, [lida]);

  const abrir = (chave: string) => {
    const novo = new Set(abertos);
    if (!novo.delete(chave)) novo.add(chave);
    setAbertos(novo);
  };
  const trechos = lida?.trechos ?? [];
  const ultimoDela = trechos.reduce((n, t, i) => (t.tipo === "rodape" ? n : i), -1);

  const desenhar = (t: Trecho, i: number) => {
    const chave = `${i} ${t.tipo}`;
    if (t.tipo === "etapas" || t.tipo === "rodape") {
      const rotulo = t.tipo === "rodape" ? "A caixa de escrever, no terminal" : linhaDasEtapas(t, i === ultimoDela && p.s.estado === "trabalhando");
      return (
        <div key={chave} className="recolhido" data-trecho={t.tipo}>
          <button type="button" aria-expanded={abertos.has(chave)} onClick={() => abrir(chave)}>
            <span className="uma-linha">{rotulo}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          {abertos.has(chave) ? <pre>{t.linhas.join("\n")}</pre> : null}
        </div>
      );
    }
    if (t.tipo === "tela" || t.tipo === "pedido") {
      return t.linhas.some((l) => l.trim()) ? (
        <pre key={chave} data-trecho={t.tipo}>
          {t.linhas.join("\n")}
        </pre>
      ) : null;
    }
    return (
      <div key={chave} className={t.tipo === "pessoa" ? "fala da-pessoa" : "fala"} data-trecho={t.tipo}>
        {paragrafos(t.linhas, lida!.colunas).map((x, n) => (x.desenho ? <pre key={n}>{x.texto}</pre> : <p key={n}>{x.texto}</p>))}
      </div>
    );
  };

  return (
    <section className="so-as-falas" aria-label="Só as falas">
      <div
        className="rolo-das-falas"
        ref={caixa}
        tabIndex={-1}
        onScroll={(e) => {
          const el = e.currentTarget;
          noFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
      >
        {lida?.telaCheia ? <p className="explica">Esta IA usa a tela inteira do terminal e só guarda o que está nela agora. As falas de antes ficam na própria IA.</p> : null}
        {trechos.map(desenhar)}
      </div>
      <div className="pe-das-falas">
        <span className="explica">Para escrever ou responder, volte ao terminal.</span>
        <button type="button" className="secundario" onClick={() => p.telas.verSoAsFalas(p.s.id, false)}>
          Voltar ao terminal
        </button>
      </div>
    </section>
  );
}

/** O que a sessão deixou: lido ao abrir a sessão, quando o estado dela muda e ao abrir a folha. */
export function useDeixou(bancada: Bancada, s: SessaoDaBancada | undefined, ligado: boolean, folha: boolean): OQueDeixou | null {
  const [lido, setLido] = useState<{ id: string; deixou: OQueDeixou } | null>(null);
  const id = ligado && s && ehMotor(s.programa) ? s.id : null;
  const estado = s?.estado;
  useEffect(() => {
    const sessao = id ? bancada.sessao(id) : undefined;
    if (!id || !sessao) return;
    let vale = true;
    void oQueDeixou(bancada.mao, sessao).then((deixou) => vale && setLido({ id, deixou }));
    return () => void (vale = false);
  }, [bancada, id, estado, folha]);
  return lido && lido.id === id ? lido.deixou : null;
}

export type PaginaDaFila = "envios" | "para-continuar";
const A_VISTA = 12;

function Grupo(p: { titulo: string; itens: { nome: string; detalhe?: string; botao?: string; fazer?: () => void }[] }) {
  if (!p.itens.length) return null;
  const mais = p.itens.length - A_VISTA;
  return (
    <section className="grupo-da-folha">
      <h3>{p.titulo}</h3>
      <ul>
        {p.itens.slice(0, A_VISTA).map((i) => (
          <li key={i.nome}>
            <span className="que">
              <span className="uma-linha" title={i.nome}>
                {i.nome}
              </span>
              {i.detalhe ? <small>{i.detalhe}</small> : null}
            </span>
            {i.botao ? (
              <button type="button" className="secundario" aria-label={`${i.botao}: ${i.nome}`} onClick={i.fazer}>
                {i.botao}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {mais > 0 ? <p className="explica">{mais === 1 ? "E mais 1." : `E mais ${mais}.`}</p> : null}
    </section>
  );
}

export function FolhaDaSessao(p: { bancada: Bancada; telas: Telas; s: SessaoDaBancada; deixou: OQueDeixou | null; irPara: (pagina: PaginaDaFila) => void; fechar: () => void }) {
  const { bancada, s, deixou } = p;
  const [nome, setNome] = useState(s.nomeManual ? s.nome : "");
  const motor = ehMotor(s.programa);

  const guardarNome = () => {
    if (nome.trim() !== (s.nomeManual ? s.nome : "")) bancada.renomear(s.id, nome);
  };
  const mostrarNaPasta = (arquivo: string) => {
    const pasta = s.pasta.replace(/\/+$/, "");
    const barra = arquivo.lastIndexOf("/");
    // O arquivo solto na própria pasta abre a pasta da sessão, vista de cima.
    const [raiz, caminho] = barra < 0 ? [pasta.slice(0, pasta.lastIndexOf("/")) || "/", pasta] : [pasta, `${pasta}/${arquivo.slice(0, barra)}`];
    void bancada.mao.abrirPasta(raiz, caminho).catch((e) => bancada.recado(`A pasta não abriu: ${e instanceof Error ? e.message : String(e)}.`, true));
  };
  const copiar = async () => {
    const termo = s.terminal ? p.telas.painel(s.terminal.id) : null;
    const fala = termo ? ultimaFala(separarFalas(todasAsLinhas(termo)), termo.cols) : null;
    if (!fala) return bancada.recado("Ainda não há resposta para copiar nesta sessão.", true);
    await bancada.mao.copiar(fala).then(
      () => bancada.recado("A última resposta foi copiada.", false),
      () => bancada.recado("Não deu para copiar: o sistema não deixou. Tente de novo.", true),
    );
  };

  const naoSeparou = motor && deixou && (!deixou.mandar || !deixou.olhar || !deixou.continuar);
  return (
    <aside className="folha-da-sessao" role="dialog" aria-label="Desta sessão" onKeyDown={(e) => e.key === "Escape" && p.fechar()}>
      <header>
        <h2>Desta sessão</h2>
        <button type="button" className="icone-texto" autoFocus onClick={p.fechar}>
          Fechar
        </button>
      </header>
      <div className="corpo-da-folha">
        <label className="campo-do-nome">
          <small>O nome da sessão</small>
          <input
            className="campo"
            placeholder={nomeDaPasta(s.pasta, bancada.mao.arquivos.home())}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            onBlur={guardarNome}
            onKeyDown={(e) => e.key === "Enter" && guardarNome()}
          />
        </label>
        {/* No alto da folha: o aviso do pé cobriria o botão lá embaixo. */}
        {motor ? (
          <button type="button" className="secundario copiar-a-ultima" disabled={!s.terminal} onClick={() => void copiar()}>
            Copiar a última resposta
          </button>
        ) : null}
        {motor && deixou ? (
          <>
            <Grupo titulo="Para mandar" itens={(deixou.mandar ?? []).map((n) => ({ nome: n, botao: "Abrir", fazer: () => p.irPara("envios") }))} />
            <Grupo titulo="Para olhar" itens={(deixou.olhar ?? []).map((n) => ({ nome: n, botao: "Mostrar na pasta", fazer: () => mostrarNaPasta(n) }))} />
            <Grupo titulo="Para continuar depois" itens={(deixou.continuar ?? []).map((n) => ({ nome: n, botao: "Abrir", fazer: () => p.irPara("para-continuar") }))} />
            <Grupo
              titulo="Para juntar"
              itens={deixou.juntar ? [{ nome: deixou.juntar.commits === 1 ? "1 commit fora da principal" : `${deixou.juntar.commits} commits fora da principal`, detalhe: `${deixou.juntar.branch}. Ao fechar a sessão, o app oferece juntar.` }] : []}
            />
            {quantasDeixou(deixou) === 0 && !naoSeparou ? <p className="explica">Esta sessão ainda não deixou nada para você.</p> : null}
            {naoSeparou ? <p className="explica">Parte do que ela deixou não dá para separar: a pasta não tem git, ou a sessão abriu antes de a cara nova ser ligada.</p> : null}
            {quantasDeixou(deixou) > 0 ? <p className="explica">É o que apareceu desde que ela abriu. Pode ter vindo de outra sessão aberta ao mesmo tempo.</p> : null}
          </>
        ) : null}
        {motor ? null : <p className="explica">No terminal comum, o app não acompanha o que fica.</p>}
      </div>
    </aside>
  );
}
