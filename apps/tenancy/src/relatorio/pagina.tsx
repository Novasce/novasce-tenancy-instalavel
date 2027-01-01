// O Relatório (A20): quanto a IA trabalhou no período, em que pastas e quando, o que o mesmo
// uso custaria pela API e quanto do limite de cada conta já foi. Só lê, e nada é gravado.
// Cada área tem altura reservada: trocar de período, carregar e falhar não movem nada.
import { useEffect, useMemo, useReducer, useState, useSyncExternalStore } from "react";
import {
  ALCANCES,
  anterior,
  aoAbrir,
  contar,
  DE_ONDE_VEM_O_PRECO,
  duracao,
  estadoDoPeriodo,
  fechado,
  fraseDoCusto,
  fraseDoPeriodo,
  inicioNaLinha,
  linhasDasContas,
  NAO_E_GASTO,
  periodoDe,
  plural,
  porQueAPartirDe,
  PRODUTO,
  proximo,
  relogio,
  rotuloDoPeriodo,
  somarCustos,
  trechosPorExtenso,
  type Conta,
  type LeituraDoRelatorio,
  type PastaNoPeriodo,
  type Periodo,
  type SessaoNoPeriodo,
} from "@novasce/relatorio";
import type { ContaDoClaude } from "../bancada/contas";
import { EstadoDaTela } from "../casca/estado";

const LER_DE_NOVO_MS = 60_000;
const PASTAS_A_VISTA = 6;
const SESSOES_A_VISTA = 200;

function LinhaDaPasta({ p, maior }: { p: PastaNoPeriodo; maior: number }) {
  return (
    <li className="pasta-do-relatorio">
      <span className="relatorio-nome" title={p.nome}>
        {p.nome}
      </span>
      <span className="barra" aria-hidden="true">
        <span style={{ width: `${maior ? (p.ms / maior) * 100 : 0}%` }} />
      </span>
      <span className="numero">{duracao(p.ms)}</span>
      <span className="numero">{plural(p.sessoes, "sessão", "sessões")}</span>
      <span className="numero">{fraseDoCusto(p.custo) ?? ""}</span>
    </li>
  );
}

function LinhaDaSessao({ s, p }: { s: SessaoNoPeriodo; p: Periodo }) {
  const parte = (t: number) => ((t - p.inicio) / (p.fim - p.inicio)) * 100;
  const extenso = trechosPorExtenso(s.trechos, p.alcance);
  return (
    <li className="sessao-do-relatorio">
      <span className="numero">{inicioNaLinha(s.trechos[0][0], p.alcance)}</span>
      <span className="relatorio-nome" title={s.pasta}>
        {s.pasta}
      </span>
      <span>{PRODUTO[s.fonte]}</span>
      <span className="trechos" role="img" aria-label={`Trechos: ${extenso}`} title={extenso}>
        {s.trechos.map(([i, f]) => (
          <span key={i} className="trecho" style={{ left: `${parte(i)}%`, width: `${parte(f) - parte(i)}%` }} />
        ))}
      </span>
      <span className="numero">{duracao(s.ms)}</span>
      <span className="numero">{fraseDoCusto(s.custo) ?? ""}</span>
    </li>
  );
}

/** As maiores, e o resto numa linha só. */
function pastasAVista(c: Conta): PastaNoPeriodo[] {
  if (c.pastas.length <= PASTAS_A_VISTA + 1) return c.pastas;
  const resto = c.pastas.slice(PASTAS_A_VISTA);
  return [
    ...c.pastas.slice(0, PASTAS_A_VISTA),
    {
      nome: `outras ${resto.length} pastas`,
      ms: resto.reduce((n, p) => n + p.ms, 0),
      sessoes: resto.reduce((n, p) => n + p.sessoes, 0),
      custo: somarCustos(resto.map((p) => p.custo)),
    },
  ];
}

export function PaginaDoRelatorio(p: { leitura: LeituraDoRelatorio; contas: ContaDoClaude[]; agora: () => number; semRelogio?: boolean; /** Dentro de O que a IA fez, que já tem o título e a rolagem. */ dentro?: boolean }) {
  const e = useSyncExternalStore(p.leitura.ouvir, p.leitura.ver);
  const [periodo, setPeriodo] = useState(() => aoAbrir(p.agora()));
  const [, passou] = useReducer((n: number) => n + 1, 0);
  const pastas = p.contas.map((c) => c.pasta);
  const ler = () => void p.leitura.ler(pastas, periodo.inicio);

  useEffect(() => {
    ler();
    window.addEventListener("focus", ler);
    const t = p.semRelogio ? null : setInterval(() => (ler(), passou()), LER_DE_NOVO_MS);
    return () => {
      window.removeEventListener("focus", ler);
      if (t) clearInterval(t);
      p.leitura.parar();
    };
  }, [p.leitura, periodo.inicio, pastas.join("\n"), p.semRelogio]);

  const agora = p.agora();
  // O que já se leu só vale para o período se a leitura começou antes dele.
  const lida = e.desde !== null && e.desde <= periodo.inicio;
  const conta = useMemo(() => contar(e.sessoes, periodo, agora), [e.sessoes, periodo, agora]);
  const fase = e.fase === "erro" ? "erro" : !lida || e.fase === "carregando" ? "carregando" : conta.sessoes.length ? "cheio" : "vazio";
  const cheio = fase === "cheio";
  const falhas = lida ? e.falhas : [];
  const custo = falhas.length ? { ...conta.custo, inteiro: false } : conta.custo;
  const falta = cheio ? porQueAPartirDe(conta, falhas) : "";
  const maior = conta.pastas[0]?.ms ?? 0;

  return (
    <div className={p.dentro ? "relatorio" : "pagina relatorio"} data-pagina={p.dentro ? undefined : "relatorio"} data-rolagem={p.dentro ? undefined : "relatorio"}>
      <header className="relatorio-topo" data-regiao="relatorio-topo">
        {p.dentro ? null : <h1>Relatório</h1>}
        <div className="segmentado" role="group" aria-label="Período">
          {ALCANCES.map((a) => (
            <button key={a.id} type="button" className={periodo.alcance === a.id ? "chip ativo" : "chip"} aria-pressed={periodo.alcance === a.id} onClick={() => setPeriodo(periodoDe(agora, a.id))}>
              {a.rotulo}
            </button>
          ))}
        </div>
        <div className="relatorio-quando">
          <button type="button" className="secundario seta" aria-label="Período anterior" onClick={() => setPeriodo(anterior(periodo))}>
            ‹
          </button>
          <span className="relatorio-periodo" aria-live="polite">
            <strong>{rotuloDoPeriodo(periodo)}</strong>
            <span className="explica">{estadoDoPeriodo(periodo, agora)}</span>
          </span>
          <button type="button" className="secundario seta" aria-label="Próximo período" disabled={!fechado(periodo, agora)} onClick={() => setPeriodo(proximo(periodo))}>
            ›
          </button>
        </div>
        <button type="button" className="secundario" onClick={ler}>
          Ler de novo
        </button>
      </header>

      <p className="relatorio-frase" data-regiao="relatorio-frase">
        {cheio ? fraseDoPeriodo(conta) : ""}
      </p>

      <div className="relatorio-lado-a-lado">
        <section className="cartao-do-relatorio" data-regiao="relatorio-contas" aria-label="O limite de cada conta">
          <h2>O limite de cada conta</h2>
          <ul>
            {linhasDasContas(e.uso, p.contas, agora).map((l) => (
              <li key={l.id} className="conta-do-relatorio" data-atencao={l.atencao ? "sim" : undefined}>
                <span className="relatorio-nome" title={l.nome}>
                  {l.nome}
                </span>
                <span className="numero">{l.valor}</span>
                <span className="barra" aria-hidden="true">
                  <span style={{ width: `${l.parte * 100}%` }} />
                </span>
                <span className="explica">{l.detalhe}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="cartao-do-relatorio" data-regiao="relatorio-custo" aria-label="O mesmo uso pela API">
          <h2>O mesmo uso pela API</h2>
          <strong className="relatorio-valor">{cheio ? (fraseDoCusto(custo) ?? "sem valor") : ""}</strong>
          <p>{NAO_E_GASTO}</p>
          <p className="explica">{DE_ONDE_VEM_O_PRECO}</p>
          <p className="relatorio-falta" title={falta}>
            {falta}
          </p>
        </section>
      </div>

      <div className="relatorio-corpo" data-regiao="relatorio-corpo">
        {cheio ? (
          <>
            <section data-regiao="relatorio-pastas" className="relatorio-pastas" aria-label="Onde o tempo foi">
              <h2>Onde o tempo foi</h2>
              <ul>
                {pastasAVista(conta).map((x) => (
                  <LinhaDaPasta key={x.nome} p={x} maior={maior} />
                ))}
              </ul>
            </section>
            <section data-regiao="relatorio-sessoes" className="relatorio-sessoes" aria-label="Os trechos de cada sessão">
              <h2>Os trechos de cada sessão</h2>
              {/* A lista rola sozinha: o que vem depois dela não anda. */}
              <ul tabIndex={0} aria-label="Sessões do período" data-rolagem="relatorio-sessoes">
                {conta.sessoes.slice(0, SESSOES_A_VISTA).map((s) => (
                  <LinhaDaSessao key={s.chave} s={s} p={periodo} />
                ))}
                {conta.sessoes.length > SESSOES_A_VISTA ? <li className="explica">{`e mais ${plural(conta.sessoes.length - SESSOES_A_VISTA, "sessão mais curta", "sessões mais curtas")}`}</li> : null}
              </ul>
            </section>
          </>
        ) : fase === "carregando" ? (
          <EstadoDaTela estado="carregando" titulo="Lendo os registros" texto={e.andou ? `${e.andou.lidos} de ${plural(e.andou.total, "arquivo", "arquivos")}. A primeira leitura é a mais longa.` : "O que o Claude, o ChatGPT e o Gemini já gravaram neste computador."} />
        ) : fase === "erro" ? (
          <EstadoDaTela estado="erro" titulo="Não deu para ler os registros" texto={e.erro} acao={{ rotulo: "Tentar de novo", fazer: ler }} />
        ) : (
          <EstadoDaTela estado="vazio" titulo="Nenhuma sessão neste período" texto="Quando o Claude, o ChatGPT ou o Gemini trabalharem neste computador, as horas aparecem aqui." />
        )}
      </div>

      <footer className="relatorio-pe" data-regiao="relatorio-pe">
        <p className="explica">
          {e.lidoEm === null ? "" : `Lido às ${relogio(e.lidoEm)}. `}
          Dos arquivos que cada ferramenta grava, só as horas, a pasta, os tokens e o limite. Nada sai deste computador.
        </p>
      </footer>
      <section className="relatorio-fora" data-regiao="relatorio-fora" aria-label="O que ficou de fora">
        {falhas.length ? (
          <>
            <h2>{falhas.length === 1 ? "1 arquivo não abriu" : `${falhas.length} arquivos não abriram`}</h2>
            <ul>
              {falhas.slice(0, 20).map((f) => (
                <li key={f.caminho}>
                  <span className="relatorio-nome" title={f.caminho}>
                    {f.caminho}
                  </span>
                  <span className="explica">{f.motivo}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
    </div>
  );
}
