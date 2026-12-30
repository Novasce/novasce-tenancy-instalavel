// O Quadro (A6): os cartões com vista, filtros e página, e a Review em três blocos.
// Tudo o que muda de conteúdo tem altura reservada: filtrar, carregar e falhar não movem nada.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { dia, type Fonte } from "@novasce/agora";
import {
  atrasado,
  BUSCA_MAX,
  chamadosAMostra,
  daLeitura,
  desde,
  dividir,
  ERRO_CORPO,
  estadoDaArea,
  faixa,
  prazoCurto,
  PRAZOS,
  primeiroNome,
  provaNaLinha,
  quantasPaginas,
  quemLevou,
  ROTULO_DO_PRAZO,
  rotuloDoEstado,
  rotuloDoTipo,
  semFiltro,
  semProva,
  TEXTO_DO_ESTADO,
  TIPOS,
  vistaQueBate,
  type CartoesAbertos,
  type Cartao,
  type EstadoDaArea,
  type EstadoDoQuadro,
  type LeituraDoQuadro,
  type Recorte,
  type Resumido,
} from "@novasce/quadro";
import { seletorAparece, TODAS, type Conta, type Pessoa } from "@novasce/tenancy";
import type { Bancada } from "../bancada/bancada";
import { EstadoDaTela, type EstadoDaTelaId } from "../casca/estado";
import { useConta } from "../conta/usar";
import { PaginaDoCartao } from "./cartao";
import { useLerDeNovo, webDoQuadro } from "./usar";

const BUSCAR_DEPOIS_MS = 400;
/** A Review pode ter centenas: o resto abre com um clique. */
const A_VISTA = 50;

export interface LugarNoQuadro {
  aba: "cartoes" | "review";
  cartao: string | null;
}

export function PaginaDoQuadro(p: {
  conta: Conta;
  leitura: LeituraDoQuadro;
  abertos: CartoesAbertos;
  bancada: Bancada;
  lugar: LugarNoQuadro;
  ir: (l: LugarNoQuadro) => void;
  entrar: () => void;
  semRelogio?: boolean;
}) {
  const conta = useConta(p.conta);
  const q = useSyncExternalStore(p.leitura.ouvir, p.leitura.ver);
  const { eu, linhas, escolha } = conta;
  const { aba, cartao } = p.lugar;
  const lista = useRef<HTMLDivElement>(null);
  const deOnde = useRef<{ id: string; rolagem: number } | null>(null);
  const agora = p.bancada.agora();
  const web = webDoQuadro(p.bancada, conta);
  const ler = () => void (eu ? p.leitura.ler(eu, escolha) : p.conta.atualizar());
  useLerDeNovo(eu ? `${eu.id} ${escolha}` : null, ler, p.semRelogio);

  // Voltar do cartão devolve a rolagem e o foco à linha de onde se saiu.
  useLayoutEffect(() => {
    if (cartao || !deOnde.current || !lista.current) return;
    lista.current.scrollTop = deOnde.current.rolagem;
    const { id } = deOnde.current;
    Array.from(lista.current.querySelectorAll<HTMLElement>("[data-cartao]")).find((x) => x.dataset.cartao === id)?.focus({ preventScroll: true });
    deOnde.current = null;
  }, [cartao]);

  if (cartao && eu) {
    return <PaginaDoCartao key={cartao} id={cartao} eu={eu} abertos={p.abertos} agora={agora} web={web} voltar={() => p.ir({ aba, cartao: null })} semRelogio={p.semRelogio} />;
  }

  const abrir = (c: Cartao) => {
    if (!eu) return;
    deOnde.current = { id: c.id, rolagem: lista.current?.scrollTop ?? 0 };
    void p.abertos.abrir(c, eu);
    p.ir({ aba, cartao: c.id });
  };
  const fora = !eu && (conta.fase === "fora" || conta.fase === "entrando");
  const naReview = aba === "review";
  const fonte: Fonte<unknown> = naReview ? pior(q.aAceitar, q.blocos) : q.lista;
  const semConta: Fonte<never> | null = eu ? null : { estado: conta.semRede ? "rede" : conta.recado ? "erro" : "carregando", valor: null, lidoEm: null };
  const estado: EstadoDaArea = estadoDaArea<unknown>(semConta ?? (naReview ? q.aAceitar : q.lista), (v) => !naReview && !(v as { cartoes: unknown[] }).cartoes.length);
  const leitura = daLeitura(fonte, agora);
  const pagina = q.lista.valor;

  return (
    <div className="pagina quadro" data-pagina="quadro" data-estado={fora ? "fora" : estado}>
      <header className="quadro-topo" data-regiao="quadro-topo">
        <h1>Quadro</h1>
        <div className="segmentado" role="tablist" aria-label="Partes do Quadro">
          {(["cartoes", "review"] as const).map((a) => (
            <button key={a} type="button" role="tab" aria-selected={aba === a} aria-label={a === "cartoes" ? "Cartões" : "Review"} className={aba === a ? "chip quadro-aba ativo" : "chip quadro-aba"} data-regiao={`quadro-aba-${a}`} onClick={() => p.ir({ aba: a, cartao: null })}>
              {a === "cartoes" ? "Cartões" : "Review"}
              <span className="quadro-conta explica">{a === "cartoes" ? (pagina?.total ?? "") : (q.aAceitar.valor?.length ?? "")}</span>
            </button>
          ))}
        </div>
        {seletorAparece(linhas) ? (
          <select className="campo quadro-seletor" aria-label="Linha" value={escolha} onChange={(e) => p.conta.escolher(e.target.value)}>
            <option value={TODAS}>Todas as linhas</option>
            {linhas.map((l) => (
              <option key={l.slug} value={l.slug}>
                {l.nome}
              </option>
            ))}
          </select>
        ) : (
          <span />
        )}
      </header>
      <div className="quadro-filtros" data-regiao="quadro-filtros">
        {naReview ? (
          <div className="quadro-da-review">
            <p className="explica">Quem fecha aceita ou devolve no Tenancy web; quem fez vê aqui o que voltou.</p>
            <button type="button" className="secundario" disabled={!eu || web.impede !== null} title={web.impede ?? undefined} onClick={() => web.ir("/tarefas/review")}>
              Aceitar no Tenancy web
            </button>
          </div>
        ) : (
          <Filtros q={q} eu={eu} filtrar={(r) => void p.leitura.filtrar(r)} />
        )}
      </div>
      <div className="quadro-aviso" data-regiao="quadro-aviso">
        <span className={leitura.velho ? "uma-linha alerta-texto" : "uma-linha explica"} role="status" title={leitura.texto}>
          {leitura.texto}
        </span>
        <button type="button" className="ligacao" disabled={naReview || !eu || semFiltro(q.recorte)} onClick={() => void p.leitura.filtrar({})}>
          Limpar filtros
        </button>
        <button type="button" className="ligacao" disabled={!eu} onClick={ler}>
          Atualizar
        </button>
      </div>
      <div className="quadro-lista" data-regiao="quadro-lista" data-rolagem="quadro" ref={lista} aria-busy={estado === "carregando"} onKeyDown={andar}>
        {fora ? (
          <EstadoDaTela estado="sem-permissao" titulo="Entre para ver o Quadro" texto="É a mesma conta do Tenancy web." acao={{ rotulo: "Entrar", fazer: p.entrar }} />
        ) : estado === "cheio" && eu ? (
          naReview ? (
            <Review q={q} eu={eu} agora={agora} abrir={abrir} />
          ) : (
            <ul>
              {pagina!.cartoes.map((c) => (
                <Linha key={c.id} c={c} hoje={dia(agora)} abrir={abrir} />
              ))}
            </ul>
          )
        ) : estado === "carregando" ? (
          <Esqueleto />
        ) : (
          <Vazio estado={estado as keyof typeof TEXTO_DO_ESTADO} filtrado={!naReview && !semFiltro(q.recorte)} limpar={() => void p.leitura.filtrar({})} ler={ler} />
        )}
      </div>
      <footer className="quadro-pe" data-regiao="quadro-pe">
        <span className="explica" role="status">
          {naReview || !pagina ? "" : faixa(pagina)}
        </span>
        <button type="button" className="secundario" data-regiao="quadro-anterior" disabled={naReview || !pagina || q.pagina <= 1} onClick={() => void p.leitura.irPara(q.pagina - 1)}>
          Anterior
        </button>
        <button type="button" className="secundario" data-regiao="quadro-proxima" disabled={naReview || !pagina || q.pagina >= quantasPaginas(pagina)} onClick={() => void p.leitura.irPara(q.pagina + 1)}>
          Próxima
        </button>
      </footer>
    </div>
  );
}

/** Das duas leituras da Review, a que falhou é a que a linha de estado conta. */
const pior = (a: Fonte<unknown>, b: Fonte<unknown>): Fonte<unknown> => (["rede", "erro"].includes(a.estado) || !["rede", "erro"].includes(b.estado) ? a : b);

/** Setas, Home e End andam pelas linhas, também de um bloco da Review ao outro; Enter abre. */
function andar(e: React.KeyboardEvent<HTMLElement>) {
  const linhas = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-cartao]"));
  const aqui = linhas.indexOf(document.activeElement as HTMLElement);
  if (aqui < 0) return;
  const para = { ArrowDown: aqui + 1, ArrowUp: aqui - 1, Home: 0, End: linhas.length - 1 }[e.key];
  if (para === undefined) return;
  e.preventDefault();
  linhas[Math.min(linhas.length - 1, Math.max(0, para))].focus();
}

const TELA: Record<keyof typeof TEXTO_DO_ESTADO, EstadoDaTelaId> = { vazio: "vazio", "sem-rede": "offline", erro: "erro", "sem-permissao": "sem-permissao" };

function Vazio(p: { estado: keyof typeof TEXTO_DO_ESTADO; filtrado: boolean; limpar: () => void; ler: () => void }) {
  const textos = p.estado === "vazio" && !p.filtrado ? { titulo: "Nenhum cartão aberto", texto: "Os chamados ficam fora desta lista até você pedir por eles." } : TEXTO_DO_ESTADO[p.estado];
  const acao = p.estado === "vazio" ? (p.filtrado ? { rotulo: "Limpar filtros", fazer: p.limpar } : undefined) : p.estado === "sem-permissao" ? undefined : { rotulo: "Tentar de novo", fazer: p.ler };
  return <EstadoDaTela estado={TELA[p.estado]} {...textos} acao={acao} />;
}

function Esqueleto() {
  return (
    <div className="quadro-esqueleto" role="status" aria-label="Lendo os cartões">
      {Array.from({ length: 8 }, (_, n) => (
        <span key={n} />
      ))}
    </div>
  );
}

function Filtros(p: { q: EstadoDoQuadro; eu: Pessoa | null; filtrar: (r: Recorte) => void }) {
  const { recorte, vistas, time, produtos, clientes, etiquetas } = p.q;
  const [busca, setBusca] = useState(recorte.busca ?? "");
  const atual = useRef(p);
  atual.current = p;
  const buscar = (texto: string) => atual.current.filtrar({ ...atual.current.q.recorte, busca: texto });
  // A vista ou o Limpar trocaram a busca: a caixa acompanha, sem apagar o que se está digitando.
  useEffect(() => setBusca((x) => (x.trim() === (recorte.busca ?? "") ? x : (recorte.busca ?? ""))), [recorte.busca]);
  useEffect(() => {
    if (busca.trim() === (atual.current.q.recorte.busca ?? "")) return;
    const t = setTimeout(() => buscar(busca), BUSCAR_DEPOIS_MS);
    return () => clearTimeout(t);
  }, [busca]);

  const vista = vistaQueBate(vistas, recorte);
  const mudar = (e: Partial<Recorte>) => p.filtrar({ ...recorte, busca, ...e });
  const nomes = (l: Resumido[]): [string, string][] => l.map((x) => [x.id, x.nome]);
  const filtro = (chave: "pessoa" | "tipo" | "produto" | "cliente" | "etiqueta" | "prazo", nome: string, todos: string, opcoes: [string, string][]) => {
    const valor = recorte[chave] ?? "";
    // O escolhido numa vista pode não estar entre os que este app já leu.
    const falta = valor && !opcoes.some(([v]) => v === valor);
    return (
      <select className={valor ? "campo ligado" : "campo"} aria-label={nome} data-regiao={`quadro-filtro-${chave}`} disabled={!p.eu} value={valor} onChange={(e) => mudar({ [chave]: e.target.value || undefined })}>
        <option value="">{todos}</option>
        {falta ? <option value={valor}>{chave === "etiqueta" ? `#${valor}` : `${nome}: outro`}</option> : null}
        {opcoes.map(([v, r]) => (
          <option key={v} value={v}>
            {r}
          </option>
        ))}
      </select>
    );
  };
  return (
    <>
      <select
        className="campo"
        aria-label="Vista"
        data-regiao="quadro-vista"
        disabled={!p.eu}
        value={vista?.id ?? ""}
        onChange={(e) => p.filtrar([...vistas.prontas, ...vistas.guardadas].find((v) => v.id === e.target.value)?.filtros ?? {})}
      >
        {vista ? null : <option value="">Sem nome</option>}
        <optgroup label="Prontas">
          {vistas.prontas.map((v) => (
            <option key={v.id} value={v.id}>
              {v.nome}
            </option>
          ))}
        </optgroup>
        {vistas.guardadas.length ? (
          <optgroup label="Suas vistas">
            {vistas.guardadas.map((v) => (
              <option key={v.id} value={v.id}>
                {v.nome}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>
      <input
        className="campo quadro-busca"
        type="search"
        placeholder="Buscar no título, na descrição, no cliente"
        aria-label="Buscar cartões"
        maxLength={BUSCA_MAX}
        disabled={!p.eu}
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") buscar(busca);
        }}
      />
      <label className="quadro-marca">
        <input type="checkbox" disabled={!p.eu} checked={recorte.repete === true} onChange={(e) => mudar({ repete: e.target.checked || undefined } as Partial<Recorte>)} />
        Só os que repetem
      </label>
      <label className="quadro-marca" title="Os chamados ficam fora por padrão: a bola é do cliente.">
        <input type="checkbox" disabled={!p.eu || recorte.tipo === "TICKET"} checked={chamadosAMostra(recorte)} onChange={(e) => mudar({ chamados: e.target.checked || undefined } as Partial<Recorte>)} />
        Com os chamados
      </label>
      {filtro("pessoa", "Pessoa", "Qualquer pessoa", [["eu", "Você"], ["ninguem", "Sem responsável"], ...nomes(time.filter((x) => x.id !== p.eu?.id))])}
      {filtro("produto", "Produto", "Todos os produtos", nomes(produtos))}
      {filtro("cliente", "Cliente", "Todos os clientes", nomes(clientes))}
      {filtro("tipo", "Tipo", "Todos os tipos", Object.entries(TIPOS))}
      {filtro("etiqueta", "Etiqueta", "Todas as etiquetas", etiquetas.map((e) => [e, `#${e}`]))}
      {filtro("prazo", "Prazo", "Qualquer prazo", PRAZOS.map((x) => [x, ROTULO_DO_PRAZO[x]]))}
    </>
  );
}

function Cadeado() {
  return (
    <svg className="quadro-cadeado" viewBox="0 0 12 12" role="img" aria-label="Restrita">
      <title>Só quem foi escolhido vê esta tarefa</title>
      <path d="M3.5 5V3.6a2.5 2.5 0 0 1 5 0V5M2.5 5h7v5h-7z" fill="none" stroke="currentColor" />
    </svg>
  );
}

function Titulo(p: { c: Cartao }) {
  return (
    <span className="quadro-titulo">
      {p.c.visibleToUserIds?.length ? <Cadeado /> : null}
      <strong className="uma-linha" title={p.c.titulo}>
        {p.c.titulo}
      </strong>
    </span>
  );
}

function Linha(p: { c: Cartao; hoje: string; abrir: (c: Cartao) => void }) {
  const { c } = p;
  return (
    <li>
      <button type="button" className="quadro-linha" data-cartao={c.id} title={[c.produto?.nome ?? "Casa", c.cliente?.nome].filter(Boolean).join(", ")} onClick={() => p.abrir(c)}>
        <span className="explica uma-linha">{rotuloDoTipo(c.kind)}</span>
        <Titulo c={c} />
        <span className="quadro-etiquetas explica uma-linha" title={c.etiquetas.map((e) => `#${e}`).join(" ")}>
          {c.etiquetas.slice(0, 2).map((e) => `#${e}`).join(" ")}
          {c.etiquetas.length > 2 ? ` +${c.etiquetas.length - 2}` : ""}
        </span>
        <span className="alerta-texto">{semProva(c) ? "sem prova" : ""}</span>
        <span className={c.status === "REVIEW" ? "alerta-texto" : "explica"}>{rotuloDoEstado(c.status)}</span>
        <span className="explica uma-linha">{c.responsavel ? primeiroNome(c.responsavel.nome) : "ninguém"}</span>
        <span className={atrasado(c, p.hoje) ? "quadro-prazo perigo-texto" : "quadro-prazo explica"}>{prazoCurto(c, p.hoje)}</span>
      </button>
    </li>
  );
}

function Review(p: { q: EstadoDoQuadro; eu: Pessoa; agora: number; abrir: (c: Cartao) => void }) {
  const [inteiros, setInteiros] = useState<string[]>([]);
  const { doTime, suas } = dividir(p.q.aAceitar.valor ?? [], p.eu.id);
  const b = p.q.blocos;
  const linha = (c: Cartao, apoio: string, meio: { texto: string; alerta?: boolean }, fim: string, chave = c.id) => (
    <li key={chave}>
      <button type="button" className="quadro-linha quadro-entrega" data-cartao={c.id} onClick={() => p.abrir(c)}>
        <span className="agora-textos">
          <Titulo c={c} />
          <span className="explica uma-linha" title={apoio}>
            {apoio}
          </span>
        </span>
        <span className={meio.alerta ? "alerta-texto uma-linha" : "explica uma-linha"} title={meio.texto}>
          {meio.texto}
        </span>
        <span className="quadro-prazo explica">{fim}</span>
      </button>
    </li>
  );
  const bloco = <T,>(titulo: string, conta: number | null, apoio: string, itens: T[], cada: (x: T) => React.ReactNode, nada: string) => {
    const todos = inteiros.includes(titulo);
    return (
      <section aria-label={titulo}>
        <h2 className="quadro-bloco">
          <span>
            {titulo}
            {conta === null ? "" : `, ${conta}`}
          </span>
          <span className="explica">{apoio}</span>
          {itens.length > A_VISTA ? (
            <button type="button" className="ligacao" onClick={() => setInteiros((x) => (todos ? x.filter((y) => y !== titulo) : [...x, titulo]))}>
              {todos ? "Ver menos" : `Ver mais ${itens.length - A_VISTA}`}
            </button>
          ) : null}
        </h2>
        {itens.length ? <ul>{(todos ? itens : itens.slice(0, A_VISTA)).map(cada)}</ul> : <p className="quadro-nada explica">{nada}</p>}
      </section>
    );
  };
  const entrega = (c: Cartao) => {
    const prova = provaNaLinha(c);
    return linha(c, `${quemLevou(c)}, ${c.produto?.nome ?? "Casa"}`, { texto: prova.rotulo, alerta: prova.tipo === "sem" }, "");
  };
  const semBlocos = b.estado === "carregando" ? "Lendo…" : b.estado === "sem-acesso" ? "Isto não é do seu papel nesta linha." : `Não deu para ler. ${ERRO_CORPO}`;
  return (
    <>
      {doTime.length || !suas.length ? bloco("A aceitar, do time", doTime.length, "sem os chamados, que esperam o cliente", doTime, entrega, "Nada esperando aceite. Quando alguém levar uma entrega à Review, ela aparece aqui, com a prova.") : null}
      {suas.length ? bloco("A aceitar, suas e sem responsável", suas.length, "", suas, entrega, "") : null}
      {bloco(
        "Devolvidos",
        b.valor?.devolvidos.length ?? null,
        "esperando quem faz",
        b.valor?.devolvidos ?? [],
        (d) => linha(d.cartao, d.orientacao ? `${d.quem ? `${primeiroNome(d.quem)}: ` : ""}${d.orientacao}` : "sem orientação escrita", { texto: d.cartao.responsavel ? primeiroNome(d.cartao.responsavel.nome) : "sem responsável" }, desde(d.quando, p.agora)),
        b.valor ? "Nada voltou da Review nos últimos 30 dias." : semBlocos,
      )}
      {bloco(
        "Aceitas em 7 dias",
        b.valor?.aceitas7d ?? null,
        "do time, nunca por pessoa",
        b.valor?.aceitas ?? [],
        (a) => linha(a.cartao, a.cartao.produto?.nome ?? "Casa", { texto: a.pelaIA ? "entregue pela IA" : "entregue por uma pessoa" }, desde(a.quando, p.agora)),
        b.valor ? "Nenhuma entrega aceita nos últimos 7 dias." : semBlocos,
      )}
    </>
  );
}
