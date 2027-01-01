// As duas escolhas de cada cérebro, nos Ajustes da cara nova. No Pessoal a ajudante
// sempre pergunta: a linha diz isso, e não há o que desligar.
import { cerebrosDe, comEscolha, escolhaDe, type Cerebro, type EscolhaDoCerebro } from "../bancada/cerebros";
import type { MaoDoHost } from "../mao/tipos";
import type { Escolhas } from "./preferencias";
import "./por-cerebro.css";

interface Da {
  mao: MaoDoHost;
  escolhas: Escolhas;
  mudar: (e: Escolhas) => void;
}

function Linha(p: { regiao: string; nome: string; diz: string; children?: React.ReactNode }) {
  return (
    <li className="linha-do-cerebro" data-regiao={p.regiao}>
      <span className="nome" title={p.nome}>
        {p.nome}
      </span>
      {p.children ?? <span />}
      <span className="explica">{p.diz}</span>
    </li>
  );
}

function Escolha<C extends keyof EscolhaDoCerebro>(p: Da & { cerebro: Cerebro; campo: C; rotulo: string; opcoes: [EscolhaDoCerebro[C], string][] }) {
  const { porCerebro } = p.escolhas;
  return (
    <select
      className="campo"
      aria-label={`${p.rotulo}: ${p.cerebro.nome}`}
      value={escolhaDe(porCerebro, p.cerebro)[p.campo]}
      onChange={(e) => p.mudar({ ...p.escolhas, porCerebro: comEscolha(porCerebro, p.cerebro, { [p.campo]: e.target.value }) })}
    >
      {p.opcoes.map(([valor, rotulo]) => (
        <option key={valor} value={valor}>
          {rotulo}
        </option>
      ))}
    </select>
  );
}

export function SecaoPorCerebro(p: Da) {
  const cerebros = cerebrosDe(p.mao);
  const de = (c: Cerebro) => escolhaDe(p.escolhas.porCerebro, c);
  return (
    <>
      <section className="grupo" data-regiao="ajudante-por-cerebro">
        <h2>A sessão ajudante</h2>
        <p className="explica">É outra sessão, aberta por uma sua para fazer uma parte do trabalho. Este aplicativo ainda não abre ajudantes: a sua escolha fica guardada e vale quando ele abrir.</p>
        <ul className="lista-de-cerebros">
          {cerebros.map((c, i) =>
            c.pessoal ? (
              <Linha key={c.raiz} regiao={`ajudante-${i}`} nome={c.nome} diz="No seu espaço, ela sempre pergunta." />
            ) : (
              <Linha key={c.raiz} regiao={`ajudante-${i}`} nome={c.nome} diz={de(c).ajudante === "abre" ? "Abre sozinha, com a tarefa à vista." : "Pergunta antes de abrir."}>
                <Escolha {...p} cerebro={c} campo="ajudante" rotulo="A ajudante" opcoes={[["pergunta", "Com o meu clique"], ["abre", "Sem clique"]]} />
              </Linha>
            ),
          )}
        </ul>
      </section>
      <section className="grupo" data-regiao="caiu-por-cerebro">
        <h2>A sessão que caiu</h2>
        <p className="explica">Ela cai quando o Tenancy ou o computador param com a sessão aberta. A conversa fica guardada. A que você encerrou não volta sozinha.</p>
        <ul className="lista-de-cerebros">
          {cerebros.map((c, i) => (
            <Linha key={c.raiz} regiao={`caiu-${i}`} nome={c.nome} diz={de(c).caiu === "continua" ? "Ao abrir o Tenancy, volta a última conversa da pasta. O próximo pedido é seu." : "Ao abrir o Tenancy, ela espera o seu clique para continuar."}>
              <Escolha {...p} cerebro={c} campo="caiu" rotulo="A sessão que caiu" opcoes={[["espera", "Com o meu clique"], ["continua", "Sozinha"]]} />
            </Linha>
          ))}
        </ul>
        <p className="explica">Vale para Claude e ChatGPT, na próxima vez que o Tenancy abrir. Com duas conversas da mesma IA na mesma pasta, ela espera você escolher qual.</p>
      </section>
    </>
  );
}
