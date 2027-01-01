// O cartão da pessoa na parte Do Quadro, a pergunta do fim da sessão e o que o Fechar o dia mostra dela.
// Só na cara nova. Cada passo troca a frase e os botões dentro do mesmo lugar.
import { useSyncExternalStore } from "react";
import { chaveDe, paraFazendo, paraFeito, podeComecar, type Andamento, type Lido, type Meu, type Respostas } from "@novasce/agora";
import type { Eu } from "@novasce/tenancy";
import { viva, type Bancada, type SessaoDaBancada } from "../bancada/bancada";
import type { Comecos } from "./comecar";
import type { Elo, Elos } from "./elos";
import { useFocoNoLugar } from "./respostas";

export interface DosCartoes {
  elos: Elos;
  comecos: Comecos;
  respostas: Respostas;
  bancada: Bancada;
}

export const useElos = (e: Elos): readonly Elo[] => useSyncExternalStore(e.ouvir, e.ver);

/** O passo de uma ida a Fazendo ou a Feito, ou null. */
export const passoDo = (c: Meu, todos: ReadonlyMap<string, Andamento>): [string, Andamento] | null => {
  for (const tipo of ["feito", "comecar"] as const) {
    const chave = chaveDe({ tipo, id: c.id });
    const a = todos.get(chave);
    if (a) return [chave, a];
  }
  return null;
};

const sessaoDo = (bancada: Bancada, e: Elo | undefined): SessaoDaBancada | null => {
  const s = e && bancada.sessao(e.sessao);
  return s && s.criadaEm === e.criadaEm ? s : null;
};

/** Os cartões cuja sessão terminou e que a pessoa pode levar a Feito: é dela a resposta. */
export function perguntas(p: { lido: Lido; eu: Eu | null; elos: readonly Elo[]; andamentos: ReadonlyMap<string, Andamento> }): Meu[] {
  const { eu } = p;
  if (!eu) return [];
  const acabou = new Set(p.elos.filter((e) => e.fase === "acabou" && e.pessoa === eu.id).map((e) => e.cartao));
  return (p.lido.meus.valor ?? []).filter((c) => acabou.has(c.id) && paraFeito(c, eu) && !passoDo(c, p.andamentos));
}

/** Diz que o cartão fica, e a pergunta não volta para esta sessão. */
function aindaNao(d: DosCartoes, c: Meu) {
  d.elos.aindaNao(c.id);
  d.bancada.recado("Certo. O cartão segue em Fazendo, no seu Quadro.", false);
}

/** Desfazer não manda nada; a sessão que já abriu segue aberta. */
function desfazer(d: DosCartoes, chave: string) {
  d.respostas.desfazer(chave);
  d.bancada.recado(chave.startsWith("comecar:") ? "O cartão ficou em Backlog. A sessão segue aberta." : "O cartão ficou em Fazendo.", false);
}

const SEM_REDE = "Sem conexão: dá para responder quando ela voltar.";
const PERGUNTA = "A sessão terminou. O cartão vai para Feito?";
const CAIU = "A sessão parou antes de terminar. O cartão segue em Fazendo.";

/** O que a linha de um cartão diz e os botões dela. */
export function aLinhaDo(p: { c: Meu; eu: Eu; apoio: string; elo: Elo | undefined; andamentos: ReadonlyMap<string, Andamento>; comSessoes: boolean; d: DosCartoes; impedeResponder: string | null; impedeAbrir: string | null; abrir: () => void; irParaSessao: (id: string) => void }) {
  const { c, eu, d } = p;
  const passo = passoDo(c, p.andamentos);
  const fase = passo?.[1].fase ?? null;
  const sessao = p.comSessoes ? sessaoDo(d.bancada, p.elo) : null;
  const fazendo = paraFazendo(c, eu);
  const feito = paraFeito(c, eu);
  const acabou = p.elo?.fase === "acabou" && c.status === "FAZENDO";
  const pergunta = acabou && !!feito;
  const abrirNaWeb: UmBotao = { rotulo: "Abrir", nome: "Abrir o cartão", fazer: p.abrir, impede: p.impedeAbrir };
  const aSessao: UmBotao | null = sessao && { rotulo: "Abrir a sessão", nome: "Abrir a sessão", fazer: () => p.irParaSessao(sessao.id) };
  const botoes: UmBotao[] =
    fase === "duvida"
      ? [{ rotulo: "Ler de novo", nome: "Ler de novo", fazer: () => void d.respostas.lerDeNovo(passo![0]) }]
      : passo && fase !== "nao"
        ? [{ rotulo: "Desfazer", nome: "Desfazer", fazer: () => desfazer(d, passo[0]), impede: fase === "indo" ? "A mudança já está saindo." : null }]
        : pergunta
          ? [
              { rotulo: "Levar para Feito", nome: "Levar para Feito", fazer: () => d.respostas.responder(feito), impede: p.impedeResponder },
              { rotulo: "Ainda não", nome: "Ainda não", fazer: () => aindaNao(d, c) },
            ]
          : aSessao && fazendo
            ? [{ rotulo: "Levar para Fazendo", nome: "Levar para Fazendo", fazer: () => d.respostas.responder(fazendo), impede: p.impedeResponder }, aSessao]
            : aSessao
              ? [aSessao, abrirNaWeb]
              : p.comSessoes && podeComecar(c, eu)
                ? [{ rotulo: "Começar", nome: "Começar", fazer: () => void d.comecos.comecar(c, eu), impede: p.impedeResponder }, abrirNaWeb]
                : [{ ...abrirNaWeb, rotulo: "Abrir o cartão" }];
  const texto = passo?.[1].texto ?? (pergunta ? PERGUNTA : acabou ? "A sessão terminou. Feito é de quem fecha: entregue na Review, pelo Tenancy web." : p.elo?.fase === "caiu" && c.status === "FAZENDO" ? CAIU : p.apoio);
  return { texto, alerta: fase === "nao" || fase === "duvida", fase, botoes };
}

interface UmBotao {
  rotulo: string;
  nome: string;
  fazer: () => void;
  impede?: string | null;
}

export function BotoesDoCartao(p: { titulo: string; fase: Andamento["fase"] | null; botoes: UmBotao[] }) {
  const { lugar, clicou } = useFocoNoLugar(p.fase ?? p.botoes[0].rotulo, p.fase === "indo");
  return (
    <span ref={lugar} className="agora-respostas" data-fase={p.fase ?? "livre"}>
      {p.botoes.map((b) => (
        <button
          key={b.rotulo}
          type="button"
          className="secundario"
          aria-label={`${b.nome}: ${p.titulo}`}
          disabled={!!b.impede}
          title={b.impede ?? undefined}
          onClick={() => {
            clicou();
            b.fazer();
          }}
        >
          {b.rotulo}
        </button>
      ))}
    </span>
  );
}

/**
 * O que o pé da janela diz de um cartão, fora do Agora: o Desfazer enquanto dá e, na página da sessão que
 * acabou (`sessao`), a pergunta do fim. Nas outras páginas a pergunta cobriria o que a pessoa está usando.
 */
export function noPe(p: { lido: Lido; eu: Eu | null; elos: readonly Elo[]; andamentos: ReadonlyMap<string, Andamento>; sessao: string | null }): { chave: string; opcao: Andamento["opcao"]; texto: string } | { pergunta: Meu } | null {
  for (const [chave, a] of p.andamentos) if (a.fase === "espera" && /^(comecar|feito):/.test(chave)) return { chave, opcao: a.opcao, texto: a.texto };
  const [pergunta] = perguntas({ ...p, elos: p.elos.filter((e) => e.sessao === p.sessao) });
  return pergunta ? { pergunta } : null;
}

export function FaixaDoCartao(p: { o: NonNullable<ReturnType<typeof noPe>>; eu: Eu; d: DosCartoes; semRede: boolean }) {
  const { o, d } = p;
  // Enquanto dá para desfazer, o mesmo recado curto das outras ações: a caixa da IA fica à vista.
  if ("chave" in o) {
    return (
      <div className="recado" aria-live="polite">
        <span data-regiao="recado" data-cartao-no-pe="">
          {o.texto}
          <button type="button" className="link" onClick={() => desfazer(d, o.chave)}>
            Desfazer
          </button>
        </span>
      </div>
    );
  }
  const { pergunta } = o;
  return (
    <div className="faixa-do-pe acento" data-regiao="cartao-da-sessao" role="status">
      <div className="textos">
        <strong title={pergunta.titulo}>{pergunta.titulo}</strong>
        <span className="explica">{PERGUNTA}</span>
      </div>
      <button type="button" className="secundario" onClick={() => aindaNao(d, pergunta)}>
        Ainda não
      </button>
      <button type="button" className="primario" disabled={p.semRede} title={p.semRede ? SEM_REDE : undefined} onClick={() => d.respostas.responder(paraFeito(pergunta, p.eu)!)}>
        Levar para Feito
      </button>
    </div>
  );
}

/** No Fechar o dia: cada cartão cuja sessão terminou, com a pergunta; e os que seguem em Fazendo com a sessão aberta. */
export function CartoesNoFecho(p: { lido: Lido; eu: Eu; andamentos: ReadonlyMap<string, Andamento>; d: DosCartoes; semRede: boolean }) {
  const elos = useElos(p.d.elos);
  const meus = new Map((p.lido.meus.valor ?? []).map((c) => [c.id, c]));
  const daPessoa = elos.filter((e) => e.pessoa === p.eu.id).flatMap((e) => (meus.has(e.cartao) ? [{ e, c: meus.get(e.cartao)! }] : []));
  if (!daPessoa.length) return null;
  const aberta = (e: Elo) => {
    const s = sessaoDo(p.d.bancada, e);
    return !!s && viva(s);
  };
  return (
    <>
      <h2>Os cartões das sessões</h2>
      {daPessoa.map(({ e, c }) => {
        const l = aLinhaDo({ c, eu: p.eu, apoio: `Segue em ${c.status === "BACKLOG" ? "Backlog" : "Fazendo"}${aberta(e) ? ", com a sessão aberta" : ""}.`, elo: e, andamentos: p.andamentos, comSessoes: false, d: p.d, impedeResponder: p.semRede ? SEM_REDE : null, impedeAbrir: null, abrir: () => {}, irParaSessao: () => {} });
        // Daqui só se responde: abrir e começar são do Agora.
        const botoes = l.fase || e.fase === "acabou" ? l.botoes.filter((b) => !/^(Abrir|Começar)/.test(b.rotulo)) : [];
        return (
          <div key={c.id} className="fecho-linha fecho-cartao" data-cartao={`fecho-${c.id}`}>
            <span aria-hidden="true" />
            <span className="cn-textos">
              <span className="uma-linha" title={c.titulo}>
                {c.titulo}
              </span>
              <span className={l.alerta ? "explica uma-linha alerta-texto" : "explica uma-linha"} role="status" title={l.texto}>
                {l.texto}
              </span>
            </span>
            {botoes.length ? <BotoesDoCartao titulo={c.titulo} fase={l.fase} botoes={botoes} /> : <span />}
          </div>
        );
      })}
    </>
  );
}
