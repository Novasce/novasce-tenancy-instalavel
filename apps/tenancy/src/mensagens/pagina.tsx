// As Mensagens: a lista das conversas da empresa ao lado da conversa aberta. O fio abre no lugar da
// conversa. Tudo o que troca de estado tem lugar guardado: ler, falhar, escrever e enviar não movem nada.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { dia, hora, hostDoLink, vistoAs } from "@novasce/agora";
import {
  agrupar,
  comoGrava,
  daEmpresa,
  daLeitura,
  esperaVoce,
  MENSAGEM_MAX,
  NAO_DEU,
  noWeb,
  ondeDe,
  porQueSoLe,
  SEM_ACESSO,
  SEM_REDE,
  total,
  trechos,
  verRespostas,
  type Conversa,
  type Fonte,
  type Mensagem,
  type Mensagens,
} from "@novasce/mensagens";
import type { Conta } from "@novasce/tenancy";
import type { Bancada } from "../bancada/bancada";
import { Iniciais } from "../cara/Pagina";
import { EstadoDaTela } from "../casca/estado";
import { useConta } from "../conta/usar";
import { webDoQuadro, type Web } from "../quadro/usar";
import { naFrente, useLeitura } from "./usar";
import "./mensagens.css";
import "./cara.css";

/** Perto assim do fim, a pessoa está vendo a última mensagem. */
const FOLGA_DO_FIM = 24;
/** A partir daqui a caixa conta as letras. */
const CONTAR_DESDE = MENSAGEM_MAX - 500;

type Area = "carregando" | "cheio" | "vazio" | "offline" | "erro" | "sem-permissao";
function areaDe<T>(f: Fonte<T>, vazio: (v: T) => boolean): Area {
  if (f.valor !== null) return vazio(f.valor) ? "vazio" : "cheio";
  if (f.estado === "rede") return "offline";
  return f.estado === "sem-acesso" ? "sem-permissao" : f.estado === "erro" ? "erro" : "carregando";
}

interface DaPagina {
  conta: Conta;
  mensagens: Mensagens;
  bancada: Bancada;
  entrar: () => void;
  semRelogio?: boolean;
}

/** Quem está na conta, a lista e em que pé ela está. Sem ninguém dentro, a lista é a que falta. */
export function useConversas(p: DaPagina) {
  const conta = useConta(p.conta);
  const e = useSyncExternalStore(p.mensagens.ouvir, p.mensagens.ver);
  const { eu } = conta;
  const fora = !eu && (conta.fase === "fora" || conta.fase === "entrando");
  const lista: Fonte<Conversa[]> = eu ? e.lista : { estado: conta.semRede ? "rede" : conta.recado ? "erro" : "carregando", valor: null, lidoEm: null };
  const area = areaDe(lista, (l) => !l.length);
  const daAberta = e.aberta && eu ? (e.fio ? e.fios[e.fio] : e.paginas[e.aberta]) : null;
  const lendo = !fora && (area === "carregando" || (daAberta !== null && (!daAberta || (daAberta.valor === null && daAberta.estado === "carregando"))));
  return { conta, e, eu, fora, lista, area, lendo, esperam: total(lista.valor ?? []) };
}

export function PaginaDasMensagens(p: DaPagina) {
  const { fora, area } = useConversas(p);
  return (
    <div className="pagina mensagens" data-pagina="mensagens" data-estado={fora ? "fora" : area}>
      <Conversas {...p} />
    </div>
  );
}

/** A lista e a conversa aberta: as duas partes da página, iguais nas duas caras. */
export function Conversas(p: DaPagina & { nova?: boolean }) {
  const { conta, e, eu, fora, lista, area, esperam } = useConversas(p);
  const { mensagens: m } = p;
  const [busca, setBusca] = useState("");
  const [soNaoLidas, setSoNaoLidas] = useState(false);
  useLeitura(m, eu?.id ?? null, p.semRelogio);
  const agora = p.bancada.agora();
  const web = webDoQuadro(p.bancada, conta);
  const grupos = agrupar(lista.valor ?? [], { busca, soNaoLidas, aberta: e.aberta });
  const leitura = daLeitura(lista, agora);
  const ler = () => {
    if (!eu) return void p.conta.atualizar();
    void m.lerLista();
    void m.ler();
  };
  const caixaDeEscrever = useRef<HTMLTextAreaElement>(null);
  const focar = useRef(false);
  const abrir = (id: string) => {
    focar.current = true;
    void m.abrir(id);
  };
  useEffect(() => {
    if (focar.current) caixaDeEscrever.current?.focus({ preventScroll: true });
    focar.current = false;
  }, [e.aberta, e.fio]);

  return (
    <>
      <section className="msg-lado" data-regiao="msg-lado" aria-label="Conversas">
        <header className="msg-topo" data-regiao="msg-topo">
          {p.nova ? null : <h1>Mensagens</h1>}
          <span className={esperam ? "alerta-texto" : "explica"} role="status">
            {area === "cheio" ? (esperam === 0 ? "Nada espera você" : esperam === 1 ? "1 espera você" : `${esperam} esperam você`) : ""}
          </span>
        </header>
        <input className="campo" type="search" aria-label="Buscar conversas" placeholder="Buscar pelo nome" disabled={area !== "cheio"} value={busca} onChange={(x) => setBusca(x.target.value)} />
        <div className="segmentado" role="group" aria-label="Quais conversas">
          {[false, true].map((so) => (
            <button key={String(so)} type="button" className={soNaoLidas === so ? "chip ativo" : "chip"} aria-pressed={soNaoLidas === so} disabled={area !== "cheio"} onClick={() => setSoNaoLidas(so)}>
              {so ? "Não lidas" : "Todas"}
            </button>
          ))}
        </div>
        <nav className="msg-lista" data-regiao="msg-lista" data-rolagem="mensagens" aria-label="Lista de conversas" aria-busy={area === "carregando" && !fora} onKeyDown={andar}>
          {area === "cheio" && !grupos.length ? <p className="msg-nada explica">Nenhuma conversa com este filtro.</p> : null}
          {area === "carregando" && !fora ? <Esqueleto rotulo="Lendo as conversas" /> : null}
          {grupos.map((g) => (
            <section key={g.titulo} aria-label={g.titulo}>
              <h2>{g.titulo}</h2>
              <ul>
                {g.conversas.map((c) => (
                  <LinhaDaConversa key={c.id} c={c} aberta={e.aberta === c.id} rascunho={m.caixa(c.id).texto.trim()} agora={agora} abrir={abrir} nova={p.nova} />
                ))}
              </ul>
            </section>
          ))}
        </nav>
        <footer className="msg-pe" data-regiao="msg-pe">
          <span className={leitura.velho ? "msg-leitura alerta-texto" : "msg-leitura explica"} role="status" title={leitura.texto}>
            {leitura.texto}
          </span>
          <button type="button" className="ligacao" disabled={fora} onClick={ler}>
            Atualizar
          </button>
        </footer>
      </section>
      <section className="msg-lugar" data-regiao="msg-lugar" aria-label="Conversa">
        {fora ? (
          <EstadoDaTela estado="sem-permissao" titulo="Entre para ver as Mensagens" texto="É a mesma conta do Tenancy web." acao={{ rotulo: "Entrar", fazer: p.entrar }} />
        ) : e.aberta && eu ? (
          <Aberta key={e.aberta} m={m} id={e.aberta} fio={e.fio} euId={eu.id} agora={agora} web={web} caixa={caixaDeEscrever} />
        ) : area === "cheio" ? (
          <EstadoDaTela estado="vazio" titulo="Escolha uma conversa" texto="A conversa abre aqui. As suas sessões seguem rodando enquanto você lê." />
        ) : (
          <SemConteudo area={area} motivo={lista.motivo} vazio={{ titulo: "Nenhuma conversa ainda", texto: "Os canais da sua linha e as suas diretas aparecem aqui. Para começar uma direta, use o Tenancy web." }} ler={ler} />
        )}
      </section>
    </>
  );
}

function SemConteudo(p: { area: Area; motivo?: string; vazio: { titulo: string; texto: string }; ler: () => void }) {
  const acao = { rotulo: "Tentar de novo", fazer: p.ler };
  switch (p.area) {
    case "carregando":
      return <EstadoDaTela estado="carregando" titulo="Lendo as mensagens" texto="Só um instante." />;
    case "offline":
      return <EstadoDaTela estado="offline" titulo="Sem conexão" texto={SEM_REDE} acao={acao} />;
    case "sem-permissao":
      return <EstadoDaTela estado="sem-permissao" titulo="Você não alcança isto" texto={p.motivo ?? SEM_ACESSO} acao={acao} />;
    case "erro":
      return <EstadoDaTela estado="erro" titulo="Não deu para ler" texto={NAO_DEU} acao={acao} />;
    default:
      return <EstadoDaTela estado="vazio" {...p.vazio} />;
  }
}

function Esqueleto(p: { rotulo: string }) {
  return (
    <div className="msg-esqueleto" role="status" aria-label={p.rotulo}>
      {[0, 1, 2, 3, 4, 5].map((n) => (
        <span key={n} />
      ))}
    </div>
  );
}

/** Setas, Home e End andam pela lista; Enter abre. */
function andar(e: React.KeyboardEvent<HTMLElement>) {
  const linhas = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-conversa]"));
  const aqui = linhas.indexOf(document.activeElement as HTMLElement);
  const para = { ArrowDown: aqui + 1, ArrowUp: aqui - 1, Home: 0, End: linhas.length - 1 }[e.key];
  if (aqui < 0 || para === undefined) return;
  e.preventDefault();
  linhas[Math.min(linhas.length - 1, Math.max(0, para))].focus();
}

const diaCurto = (d: string): string => `${d.slice(8)}/${d.slice(5, 7)}`;

function LinhaDaConversa(p: { c: Conversa; aberta: boolean; rascunho: string; agora: number; abrir: (id: string) => void; nova?: boolean }) {
  const { c } = p;
  const u = c.ultima;
  const em = u ? Date.parse(u.em) : null;
  const baixo = p.rascunho ? `Rascunho: ${p.rascunho}` : u ? (u.quem && c.tipo !== "DIRETA" ? `${u.quem.split(/\s+/)[0]}: ${u.texto}` : u.texto) || "Arquivo" : "Nenhuma mensagem";
  const novas = Math.max(c.naoLidas, c.mencoes);
  return (
    <li>
      <button type="button" className={p.aberta ? "msg-linha ativo" : "msg-linha"} data-conversa={c.id} data-novas={novas > 0 || undefined} aria-current={p.aberta ? "true" : undefined} onClick={() => p.abrir(c.id)}>
        {p.nova ? <Iniciais nome={c.nome} canal={c.tipo === "LINHA" || c.tipo === "PRODUTO"} /> : null}
        <strong className="uma-linha" title={c.nome}>
          {c.nome}
        </strong>
        <span className="msg-quando explica">{em === null ? "" : dia(em) === dia(p.agora) ? hora(em) : diaCurto(dia(em))}</span>
        <span className={p.rascunho ? "uma-linha alerta-texto" : "uma-linha explica"}>{baixo}</span>
        <span className={esperaVoce(c) ? "contador ambar" : "contador"} title={novas ? `${novas} não ${novas === 1 ? "lida" : "lidas"}` : undefined}>
          {novas ? (novas > 99 ? "99+" : novas) : ""}
        </span>
      </button>
    </li>
  );
}

function sobreAConversa(c: Conversa): string {
  const tipo: Record<string, string> = { LINHA: "Canal da linha", PRODUTO: c.linha ? `Canal do produto, ${c.linha}` : "Canal do produto", DIRETA: c.online ? "Direta, com o Tenancy aberto agora" : "Direta", GRUPO: "Grupo" };
  const ia = c.iaLe.length ? `. A IA de ${c.iaLe.join(" e a de ")} lê esta conversa` : "";
  return `${daEmpresa(c) ? (tipo[c.tipo] ?? "") : "De fora da empresa"}${ia}`;
}

function Aberta(p: { m: Mensagens; id: string; fio: string | null; euId: string; agora: number; web: Web; caixa: React.RefObject<HTMLTextAreaElement> }) {
  const { m, id, fio, agora, web } = p;
  const e = m.ver();
  const c = m.conversa(id);
  const pagina: Fonte<{ mensagens: Mensagem[]; anteriores: boolean }> = e.paginas[id] ?? { estado: "carregando", valor: null, lidoEm: null };
  const doFio = fio ? (e.fios[fio] ?? { estado: "carregando", valor: null, lidoEm: null }) : null;
  const fonte: Fonte<unknown> = doFio ?? pagina;
  const lista = doFio ? (doFio.valor ? [doFio.valor.mae, ...doFio.valor.respostas] : []) : (pagina.valor?.mensagens ?? []);
  const area = areaDe<unknown>(fonte, () => !lista.length);
  const leitura = daLeitura(fonte, agora);
  // Ao voltar do fio, a conversa volta para onde estava.
  const deOnde = useRef<number | null>(null);
  const semNome = area === "sem-permissao";

  return (
    <div
      className="msg-aberta"
      data-aberta={ondeDe(id, fio)}
      data-estado={area}
      onKeyDown={(x) => {
        if (x.key === "Escape" && fio) m.fecharFio();
      }}
    >
      <header className="msg-cabeca" data-regiao="msg-cabeca">
        <button type="button" className="secundario" data-regiao="msg-voltar" disabled={!fio} onClick={() => m.fecharFio()}>
          Voltar
        </button>
        <span className="agora-textos">
          <strong className="uma-linha" title={semNome ? undefined : c?.nome}>
            {semNome || !c ? "Conversa" : fio ? `Fio em ${c.nome}` : c.nome}
          </strong>
          <span className="uma-linha explica" title={semNome || !c ? undefined : sobreAConversa(c)}>
            {semNome || !c ? "" : sobreAConversa(c)}
          </span>
        </span>
        <button type="button" className="secundario" disabled={web.impede !== null} title={web.impede ?? undefined} onClick={() => web.ir(noWeb(id, fio))}>
          Abrir no Tenancy web
        </button>
      </header>
      <p className={leitura.velho ? "msg-situacao uma-linha alerta-texto" : "msg-situacao uma-linha explica"} data-regiao="msg-situacao" role="status" title={leitura.texto}>
        {leitura.texto}
      </p>
      <div className="msg-corpo" data-regiao="msg-corpo">
        {area === "cheio" ? (
          <Fluxo key={ondeDe(id, fio)} m={m} lista={lista} euId={p.euId} agora={agora} web={web} noFio={fio !== null} anteriores={!fio && !!pagina.valor?.anteriores} lendo={e.lendoAnteriores} novasDesde={fio ? null : e.novasDesde} soLe={c ? porQueSoLe(c) : null} deOnde={deOnde} />
        ) : (
          <SemConteudo area={area} motivo={fonte.motivo} vazio={{ titulo: "Nenhuma mensagem ainda", texto: c && !porQueSoLe(c) ? "Escreva a primeira na caixa aqui embaixo." : "Ninguém escreveu nesta conversa." }} ler={() => void m.ler()} />
        )}
      </div>
      <CaixaDeEscrever m={m} c={c} onde={ondeDe(id, fio)} semAcesso={semNome} campo={p.caixa} />
    </div>
  );
}

function rotuloDoDia(d: string, agora: number): string {
  if (d === dia(agora)) return "Hoje";
  if (d === dia(agora - 86_400_000)) return "Ontem";
  return `${diaCurto(d)}/${d.slice(0, 4)}`;
}

function Fluxo(p: {
  m: Mensagens;
  lista: Mensagem[];
  euId: string;
  agora: number;
  web: Web;
  noFio: boolean;
  anteriores: boolean;
  lendo: boolean;
  novasDesde: string | null;
  soLe: string | null;
  deOnde: React.MutableRefObject<number | null>;
}) {
  const { m, lista } = p;
  const rolo = useRef<HTMLDivElement>(null);
  const antes = useRef<{ primeira: string; ultima: string; altura: number } | null>(null);
  const noFim = useRef(true);
  const [abaixo, setAbaixo] = useState(false);
  const primeira = lista[0].id;
  const ultima = lista[lista.length - 1];

  const avaliar = () => void m.vista(noFim.current && naFrente());
  const aoRolar = () => {
    const r = rolo.current;
    if (!r) return;
    noFim.current = r.scrollHeight - r.scrollTop - r.clientHeight <= FOLGA_DO_FIM;
    if (noFim.current) setAbaixo(false);
    avaliar();
  };
  const irAoFim = () => {
    if (rolo.current) rolo.current.scrollTop = rolo.current.scrollHeight;
    aoRolar();
  };

  // Abrir mostra o fim; o passado que chega por cima não empurra o que se lê; a nova só puxa quem já estava no fim.
  useLayoutEffect(() => {
    const r = rolo.current;
    if (!r) return;
    const a = antes.current;
    if (!a) {
      r.scrollTop = !p.noFio && p.deOnde.current !== null ? p.deOnde.current : r.scrollHeight;
      if (!p.noFio) p.deOnde.current = null;
    } else {
      if (a.primeira !== primeira) r.scrollTop += r.scrollHeight - a.altura;
      if (a.ultima !== ultima.id) {
        if (noFim.current || ultima.autorId === p.euId) r.scrollTop = r.scrollHeight;
        else setAbaixo(true);
      }
    }
    antes.current = { primeira, ultima: ultima.id, altura: r.scrollHeight };
    aoRolar();
  }, [primeira, ultima.id]);

  useEffect(() => {
    const mudou = () => avaliar();
    window.addEventListener("focus", mudou);
    window.addEventListener("blur", mudou);
    document.addEventListener("visibilitychange", mudou);
    window.addEventListener("resize", aoRolar);
    return () => {
      window.removeEventListener("focus", mudou);
      window.removeEventListener("blur", mudou);
      document.removeEventListener("visibilitychange", mudou);
      window.removeEventListener("resize", aoRolar);
      void m.vista(false);
    };
  }, [m]);

  const nova = p.novasDesde === null ? -1 : lista.findIndex((x) => x.em > p.novasDesde! && x.autorId !== p.euId);
  return (
    <>
      <div className="msg-rolo" data-regiao="msg-rolo" data-rolagem="conversa" ref={rolo} role="log" aria-label="Mensagens" tabIndex={0} onScroll={aoRolar}>
        <div className="msg-antes">
          {p.anteriores ? (
            <button type="button" className="ligacao" disabled={p.lendo} onClick={() => void m.lerAnteriores()}>
              {p.lendo ? "Lendo as anteriores…" : "Ver as anteriores"}
            </button>
          ) : (
            <span className="explica">{p.noFio ? "O fio começa aqui" : "A conversa começa aqui"}</span>
          )}
        </div>
        {lista.map((x, n) => {
          const d = dia(Date.parse(x.em));
          return (
            <div key={x.id}>
              {n === 0 || dia(Date.parse(lista[n - 1].em)) !== d ? <p className="msg-dia explica">{rotuloDoDia(d, p.agora)}</p> : null}
              {n === nova ? <p className="msg-dia alerta-texto">Novas</p> : null}
              <UmaMensagem
                x={x}
                minha={x.autorId === p.euId && x.dePessoa}
                agora={p.agora}
                web={p.web}
                noFio={p.noFio}
                soLe={p.soLe}
                responder={() => m.citar(x)}
                abrirFio={() => {
                  p.deOnde.current = rolo.current?.scrollTop ?? null;
                  void m.abrirFio(x.mae ?? x.id);
                }}
              />
            </div>
          );
        })}
      </div>
      <button type="button" className="primario msg-abaixo" hidden={!abaixo} onClick={irAoFim}>
        Há mensagens novas abaixo
      </button>
    </>
  );
}

/** O texto de qualquer origem entra só como texto; o link é um botão que mostra o endereço e abre o navegador. */
function Texto(p: { texto: string; web: Web }) {
  return (
    <p className="msg-texto">
      {trechos(p.texto).map((t, n) =>
        t.tipo === "link" ? (
          <button key={n} type="button" className="ligacao" title={`Abre no navegador: ${hostDoLink(t.texto) ?? ""}`} onClick={() => p.web.abrir(t.texto)}>
            {t.texto}
          </button>
        ) : t.tipo === "mencao" ? (
          <strong key={n}>{t.texto}</strong>
        ) : (
          t.texto
        ),
      )}
    </p>
  );
}

function UmaMensagem(p: { x: Mensagem; minha: boolean; agora: number; web: Web; noFio: boolean; soLe: string | null; responder: () => void; abrirFio: () => void }) {
  const { x, web } = p;
  const em = Date.parse(x.em);
  return (
    <article className={p.minha ? "msg-uma minha" : "msg-uma"} data-mensagem={x.id}>
      <header>
        <strong>{p.minha ? "Você" : x.quem}</strong>
        <span className="explica" title={vistoAs(em, p.agora)}>
          {hora(em)}
          {x.editada ? ", editada" : ""}
        </span>
      </header>
      {x.cita ? (
        <p className="msg-cita uma-linha explica" title={`${x.cita.quem}: ${x.cita.texto}`}>
          {x.cita.quem}: {x.cita.texto}
        </p>
      ) : null}
      {x.apagada ? <p className="explica">{x.apagada}</p> : null}
      {x.texto ? <Texto texto={x.texto} web={web} /> : null}
      {x.encaminhada ? (
        <div className="msg-cita">
          <p className="explica">
            Encaminhada de {x.encaminhada.de}, escrita por {x.encaminhada.quem}
          </p>
          <Texto texto={x.encaminhada.texto} web={web} />
        </div>
      ) : null}
      {x.anexos.map((a) => {
        const abre = a.url !== null && hostDoLink(a.url) !== null;
        return (
          <button key={a.id} type="button" className="ligacao msg-anexo uma-linha" disabled={!abre} title={abre ? "Abre no navegador" : "O Tenancy não mandou o endereço deste arquivo. Atualize, ou abra no Tenancy web."} onClick={() => abre && web.abrir(a.url!)}>
            {[a.nome, a.tamanho].filter(Boolean).join(", ")}
          </button>
        );
      })}
      {x.apagada || p.noFio ? null : (
        <div className="msg-gestos">
          <button type="button" className="ligacao" disabled={p.soLe !== null} title={p.soLe ?? undefined} onClick={p.responder}>
            Responder
          </button>
          <button type="button" className="ligacao" onClick={p.abrirFio}>
            {verRespostas(x.respostas)}
          </button>
        </div>
      )}
    </article>
  );
}

const TOM = { ok: "ok-texto", erro: "perigo-texto", duvida: "alerta-texto", alerta: "alerta-texto" } as const;

function CaixaDeEscrever(p: { m: Mensagens; c: Conversa | null; onde: string; semAcesso: boolean; campo: React.RefObject<HTMLTextAreaElement> }) {
  const { m, c } = p;
  const x = m.caixa(p.onde);
  const { semCopia } = m.ver();
  const soLe = p.semAcesso ? "Esta conversa não está ao seu alcance." : c && porQueSoLe(c);
  const impede = m.porQueNaoEnvia();
  const vai = comoGrava(x.texto);
  const dica: [string, string] = x.aviso
    ? [TOM[x.aviso.tom], x.aviso.texto]
    : semCopia
      ? ["alerta-texto", "O texto não enviado não coube no disco deste computador: se o Tenancy fechar agora, ele se perde."]
      : vai.length > CONTAR_DESDE
        ? [vai.length > MENSAGEM_MAX ? "perigo-texto" : "explica", `${vai.length.toLocaleString("pt-BR")} de ${MENSAGEM_MAX.toLocaleString("pt-BR")} letras`]
        : vai !== x.texto.trim()
          ? ["alerta-texto", "O Tenancy tira os sinais < e > e o que fica entre eles: a mensagem vai sem isso."]
          : ["explica", soLe ? "" : "Ctrl+Enter envia."];
  return (
    <form
      className="msg-caixa"
      data-regiao="msg-caixa"
      onSubmit={(e) => {
        e.preventDefault();
        void m.enviar();
      }}
    >
      <div className="msg-citando" data-regiao="msg-citando">
        <span className="uma-linha explica" title={x.cita ? `${x.cita.quem}: ${x.cita.texto}` : undefined}>
          {x.cita ? `Respondendo a ${x.cita.quem}: ${x.cita.texto}` : ""}
        </span>
        <button type="button" className="ligacao" style={{ visibility: x.cita ? "visible" : "hidden" }} onClick={() => m.citar(null)}>
          Tirar
        </button>
      </div>
      <textarea
        ref={p.campo}
        className="campo"
        data-regiao="msg-campo"
        aria-label="Mensagem"
        placeholder={soLe ?? "Escreva uma mensagem"}
        disabled={soLe !== null}
        value={x.texto}
        onChange={(e) => m.rascunhar(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.nativeEvent.isComposing) return;
          e.preventDefault();
          if (!e.repeat) void m.enviar();
        }}
      />
      <button type="submit" className="primario" data-regiao="msg-enviar" disabled={impede !== null || !x.texto.trim()} title={impede ?? undefined}>
        {x.indo ? "Enviando…" : "Enviar"}
      </button>
      <span className={`msg-aviso ${dica[0]}`} role="status" data-aviso={x.aviso?.tom}>
        {dica[1]}
      </span>
      <button type="button" className={x.duvida ? "primario" : "secundario"} data-regiao="msg-ler" disabled={x.indo} onClick={() => void m.ler()}>
        Ler de novo
      </button>
    </form>
  );
}
