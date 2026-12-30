// O cartão aberto: os dados, a descrição, os comentários e o histórico, e as duas
// escritas (mover e comentar). O resultado de cada uma sai na mesma linha, sempre no lugar.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { dia, hora, vistoAs } from "@novasce/agora";
import {
  atrasado,
  contaDaLista,
  daLeitura,
  ERRO_CORPO,
  estadoDaArea,
  outraColuna,
  porQueNaoComenta,
  porQueNaoMove,
  prazoCurto,
  provaNaLinha,
  quemFez,
  rotuloDaPrioridade,
  rotuloDoEstado,
  rotuloDoTipo,
  trechos,
  verAnteriores,
  type Aberto,
  type CartoesAbertos,
  type Ficha,
} from "@novasce/quadro";
import type { Pessoa } from "@novasce/tenancy";
import { EstadoDaTela } from "../casca/estado";
import { useLerDeNovo, type Web } from "./usar";

const EM_DUVIDA = "Leia de novo antes: não dá para saber se o último pedido gravou.";

export function PaginaDoCartao(p: { id: string; eu: Pessoa; abertos: CartoesAbertos; agora: number; web: Web; voltar: () => void; semRelogio?: boolean }) {
  const a = useSyncExternalStore(p.abertos.ouvir, () => p.abertos.ver(p.id));
  const { id, eu, abertos, agora, web } = p;
  const ler = () => void abertos.ler(id, eu);
  // Quem abriu já pediu a primeira leitura; daqui em diante, ao voltar à janela ou à rede.
  const abriu = useRef(false);
  useLerDeNovo(
    id,
    () => {
      if (abriu.current) ler();
      abriu.current = true;
    },
    p.semRelogio,
  );
  const topo = useRef<HTMLButtonElement>(null);
  useEffect(() => topo.current?.focus(), []);
  if (!a) return <div className="pagina" data-pagina="quadro" />;

  const c = a.cartao;
  const hoje = dia(agora);
  const estado = estadoDaArea(a.ficha, () => false);
  const lido = daLeitura(a.ficha, agora);
  const semAcesso = estado === "sem-permissao";
  const espera = a.indo ? "Espere o pedido de agora terminar." : a.duvida ? EM_DUVIDA : estado !== "cheio" ? "Espere o cartão ser lido." : null;
  const naoMove = porQueNaoMove(c, eu);
  const naoComenta = porQueNaoComenta(c, eu);
  const dados: [string, string, boolean?][] = [
    ["Coluna", rotuloDoEstado(c.status)],
    c.inicio === null ? ["Prazo", prazoCurto(c, hoje), atrasado(c, hoje)] : ["Horário", `${dia(c.inicio).split("-").reverse().slice(0, 2).join("/")} às ${hora(c.inicio)}`],
    ["Responsável", c.responsavel?.nome ?? "ninguém"],
    ["Prioridade", rotuloDaPrioridade(c.prioridade)],
    ["Tipo", rotuloDoTipo(c.kind)],
    ["Produto", c.produto?.nome ?? "Casa"],
    ["Cliente", c.cliente?.nome ?? "nenhum"],
    ["Etiquetas", c.etiquetas.map((e) => `#${e}`).join(" ") || "nenhuma"],
  ];

  return (
    <div
      className="pagina quadro-cartao"
      data-pagina="quadro"
      data-cartao-aberto={id}
      data-estado={estado}
      onKeyDown={(e) => {
        if (e.key === "Escape") p.voltar();
      }}
    >
      <header className="quadro-cartao-topo" data-regiao="cartao-topo">
        <button type="button" className="secundario" ref={topo} onClick={p.voltar}>
          Voltar ao Quadro
        </button>
        <span className={lido.velho ? "uma-linha alerta-texto" : "uma-linha explica"} role="status" title={lido.texto}>
          {lido.texto}
        </span>
        <button type="button" className="secundario" disabled={web.impede !== null} title={web.impede ?? undefined} onClick={() => web.ir(`/tarefas/${encodeURIComponent(id)}`)}>
          Abrir no Tenancy web
        </button>
      </header>
      <h1 className="quadro-cartao-titulo" data-regiao="cartao-titulo" title={semAcesso ? undefined : c.titulo}>
        {semAcesso ? "Cartão" : c.titulo}
      </h1>
      <dl className="quadro-dados" data-regiao="cartao-dados">
        {dados.map(([rotulo, valor, alerta]) => (
          <div key={rotulo}>
            <dt className="rotulo-de-campo">{rotulo}</dt>
            <dd className={alerta ? "uma-linha perigo-texto" : "uma-linha"} title={semAcesso ? undefined : valor}>
              {semAcesso ? "" : valor}
            </dd>
          </div>
        ))}
      </dl>
      <div className="quadro-acoes" data-regiao="cartao-acoes">
        <button type="button" className="secundario" data-regiao="cartao-mover" disabled={naoMove !== null || espera !== null} title={naoMove ?? espera ?? undefined} onClick={() => void abertos.mover(id, eu)}>
          {a.indo === "mover" ? "Movendo…" : `Mover para ${rotuloDoEstado(outraColuna(c.status))}`}
        </button>
        <span className={a.aviso ? TOM[a.aviso.tom] : "explica"} role="status" data-aviso={a.aviso?.tom}>
          {a.aviso?.texto ?? (semAcesso ? "" : (naoMove ?? (c.visibleToUserIds?.length ? "Restrita: só quem foi escolhido vê esta tarefa." : "")))}
        </span>
        {a.desfazer ? (
          <button type="button" className="secundario" data-regiao="cartao-direita" disabled={espera !== null} onClick={() => void abertos.desfazer(id, eu)}>
            Desfazer
          </button>
        ) : (
          <button type="button" className={a.duvida ? "primario" : "secundario"} data-regiao="cartao-direita" disabled={a.indo !== null} onClick={ler}>
            Ler de novo
          </button>
        )}
      </div>
      <div className="quadro-corpo" data-regiao="cartao-corpo" data-rolagem="cartao" aria-busy={estado === "carregando"}>
        {estado === "cheio" ? (
          <Corpo a={a} ficha={a.ficha.valor!} agora={agora} web={web} anteriores={() => abertos.verAnteriores(id, eu)} />
        ) : estado === "carregando" ? (
          <div className="quadro-esqueleto" role="status" aria-label="Lendo o cartão">
            {[0, 1, 2, 3].map((n) => (
              <span key={n} />
            ))}
          </div>
        ) : semAcesso ? (
          <EstadoDaTela estado="sem-permissao" titulo="Este cartão não está ao seu alcance" texto="Ele pode ter mudado de linha, ficado restrito ou sido apagado. Quem administra a linha sabe dizer." />
        ) : (
          <EstadoDaTela estado={estado === "sem-rede" ? "offline" : "erro"} titulo={estado === "sem-rede" ? "Sem conexão" : "Não deu para carregar o cartão"} texto={ERRO_CORPO} acao={{ rotulo: "Tentar de novo", fazer: ler }} />
        )}
      </div>
      <form
        className="quadro-caixa"
        data-regiao="cartao-caixa"
        onSubmit={(e) => {
          e.preventDefault();
          void abertos.comentar(id, eu);
        }}
      >
        <textarea
          className="campo"
          aria-label="Comentário interno"
          placeholder={semAcesso ? "" : (naoComenta ?? "Escreva um comentário interno. O cliente não vê.")}
          disabled={semAcesso || naoComenta !== null}
          value={a.rascunho}
          onChange={(e) => abertos.rascunhar(id, e.target.value)}
        />
        <button type="submit" className="primario" data-regiao="cartao-comentar" disabled={semAcesso || naoComenta !== null || espera !== null || !a.rascunho.trim()} title={naoComenta ?? espera ?? undefined}>
          {a.indo === "comentar" ? "Enviando…" : "Comentar"}
        </button>
      </form>
    </div>
  );
}

const TOM = { ok: "ok-texto", erro: "perigo-texto", duvida: "alerta-texto" } as const;

function Corpo(p: { a: Aberto; ficha: Ficha; agora: number; web: Web; anteriores: () => Promise<void> }) {
  const { comentarios, historico } = p.a;
  const [abrindo, setAbrindo] = useState(false);
  const partes = trechos(p.ficha.descricao ?? "");
  const prova = p.ficha.prova ? provaNaLinha(p.ficha) : null;
  const fio = comentarios.valor;
  const naoLeu = (estado: string, oque: string) => <p className="explica">{estado === "carregando" ? "Lendo…" : `Não deu para ler ${oque}. ${ERRO_CORPO}`}</p>;
  return (
    <>
      <section aria-label="Descrição">
        <h2>
          Descrição <span className="explica">{contaDaLista(partes)}</span>
        </h2>
        {partes.length ? (
          partes.map((t, n) =>
            t.tipo === "texto" ? (
              <p key={n} className="quadro-texto">
                {t.texto}
              </p>
            ) : (
              <label key={n} className="quadro-item" data-nivel={t.nivel}>
                <input type="checkbox" checked={t.feito} disabled readOnly />
                <span>{t.texto}</span>
              </label>
            ),
          )
        ) : (
          <p className="explica">Sem descrição.</p>
        )}
      </section>
      {prova ? (
        <section aria-label="Prova">
          <h2>Prova</h2>
          {prova.tipo === "link" ? (
            <button type="button" className="ligacao" title={prova.url} onClick={() => p.web.abrir(prova.url)}>
              {prova.rotulo}
            </button>
          ) : (
            <p className="quadro-texto">{p.ficha.prova}</p>
          )}
        </section>
      ) : null}
      <section aria-label="Comentários">
        <h2>
          Comentários <span className="explica">{fio ? fio.total : ""}</span>
        </h2>
        {fio?.anteriores ? (
          <button
            type="button"
            className="ligacao"
            disabled={abrindo}
            onClick={() => {
              setAbrindo(true);
              void p.anteriores().finally(() => setAbrindo(false));
            }}
          >
            {verAnteriores(fio.anteriores)}
          </button>
        ) : null}
        {fio
          ? fio.lista.map((c) => (
              <article key={c.id} className="quadro-comentario" data-comentario={c.id}>
                <header className="explica">
                  <strong>{quemFez(c.origem, c.autor)}</strong> {c.quando === null ? "" : vistoAs(c.quando, p.agora)}
                  {c.aoCliente ? <span className="alerta-texto"> enviado ao cliente</span> : null}
                </header>
                <p className="quadro-texto">{c.texto}</p>
              </article>
            ))
          : naoLeu(comentarios.estado, "os comentários")}
        {fio && !fio.lista.length ? <p className="explica">Sem comentários ainda.</p> : null}
      </section>
      <section aria-label="Histórico">
        <h2>Histórico</h2>
        {historico.valor ? (
          <ul className="quadro-historico">
            {historico.valor.map((m) => (
              <li key={m.id}>
                <span>{m.texto}</span> <span className="explica">{[m.quem, m.quando === null ? "" : vistoAs(m.quando, p.agora)].filter(Boolean).join(", ")}</span>
              </li>
            ))}
          </ul>
        ) : (
          naoLeu(historico.estado, "o histórico")
        )}
        {historico.valor && !historico.valor.length ? <p className="explica">Sem mudança de coluna registrada.</p> : null}
      </section>
    </>
  );
}
