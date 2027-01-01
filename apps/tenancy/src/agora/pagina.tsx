// O Agora: a página inicial de quem entrou. Só lê o Tenancy; cada botão abre a tela
// do web que resolve, ou a sessão deste computador. Todo lugar que muda de conteúdo
// tem altura reservada: carregar, falhar e voltar não movem nada.
import { useEffect, useReducer, useState, useSyncExternalStore } from "react";
import { agrupar, estadoDaLista, foraDaLinha, LIMITE_DA_LISTA, porEtapa, primario, ROTULO_DA_ETAPA, titulo, UmaPorVez, type EstadoDaLista, type ItemDoAgora, type LeituraDoAgora, type Respostas, vistoAs } from "@novasce/agora";
import { seletorAparece, TODAS, type Conta } from "@novasce/tenancy";
import type { Bancada } from "../bancada/bancada";
import type { Telas } from "../bancada/telas";
import { useBancada } from "../casca/usar";
import { EstadoDaTela } from "../casca/estado";
import { useConta } from "../conta/usar";
import { oQueEspera } from "./daqui";
import { FecharODia } from "./fechar";
import { CartoesNoFecho, type DosCartoes } from "./cartoes";
import { AgoraNovo } from "./nova";
import { avisoDaLeitura, celulasDoDia, dataPorExtenso, TITULO, VAZIOS, type Partes } from "./partes";
import { useRespostas } from "./respostas";
import { TelaUmaPorVez, type Passada } from "./uma";

const LER_DE_NOVO_MS = 5 * 60_000;
/** Voltar à janela lê de novo, mas não a cada troca de janela. */
const FOLGA_DO_FOCO_MS = 60_000;
const SEM_WEB = "Falta o endereço do Tenancy web neste computador. Peça a quem administra.";
const SEM_REDE = "Sem conexão: o Tenancy web abre quando ela voltar.";
const SEM_REDE_PARA_RESPONDER = "Sem conexão: dá para responder quando ela voltar.";

export function PaginaDoAgora(p: {
  conta: Conta;
  leitura: LeituraDoAgora;
  /** O que se responde com um toque: só a cara nova mostra. */
  respostas: Respostas;
  /** Começar de um cartão e a pergunta do fim: também só da cara nova. */
  dosCartoes: DosCartoes;
  bancada: Bancada;
  telas: Telas;
  /** Sem o modo avançado, as sessões não aparecem. */
  comSessoes: boolean;
  passada: Passada | null;
  mudarPassada: (x: Passada | null) => void;
  irParaSessao: (id: string) => void;
  entrar: () => void;
  semRelogio?: boolean;
  /** A cara nova: as mesmas leituras e os mesmos botões, noutro desenho. */
  nova?: boolean;
}) {
  const conta = useConta(p.conta);
  const lido = useSyncExternalStore(p.leitura.ouvir, p.leitura.ver);
  const andamentos = useRespostas(p.respostas);
  useBancada(p.bancada);
  const [fechando, setFechando] = useState(false);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [, passou] = useReducer((n: number) => n + 1, 0);
  const { eu, linhas, escolha } = conta;
  const { mao } = p.bancada;
  const agora = p.bancada.agora();

  // Entrou, voltou à página, à janela ou à rede: lê. O relógio só redesenha as horas.
  useEffect(() => {
    if (!eu) return;
    let ultima = 0;
    const ler = () => {
      ultima = Date.now();
      void p.leitura.ler(eu);
    };
    const foco = () => {
      if (Date.now() - ultima > FOLGA_DO_FOCO_MS) ler();
    };
    ler();
    window.addEventListener("focus", foco);
    window.addEventListener("online", ler);
    const relogios = p.semRelogio ? [] : [setInterval(ler, LER_DE_NOVO_MS), setInterval(passou, 30_000)];
    return () => {
      window.removeEventListener("focus", foco);
      window.removeEventListener("online", ler);
      relogios.forEach(clearInterval);
    };
  }, [eu, p.leitura, p.semRelogio]);

  const base = mao.conta.baseDoWeb;
  /** O que impede de ir ao Tenancy web agora, ou null. */
  const semWeb = base === null ? SEM_WEB : conta.semRede ? SEM_REDE : null;
  const abrir = async (url: string): Promise<boolean> => {
    try {
      await mao.abrirNoNavegador(url);
      return true;
    } catch {
      p.bancada.recado("O navegador não abriu. Tente de novo.", true);
      return false;
    }
  };
  const abrirNoWeb = async (rota: string) => base !== null && (await abrir(base + rota));
  const levar = async (i: ItemDoAgora) => {
    if (i.leva.tipo === "web") return abrirNoWeb(i.leva.rota);
    if (i.leva.tipo === "sessao") p.irParaSessao(i.leva.id);
    return i.leva.tipo === "sessao";
  };
  /** O que impede o botão de um item, ou null. */
  const pode = (i: ItemDoAgora) => (i.leva.tipo !== "web" ? null : (semWeb ?? (i.esperaConexao ? SEM_REDE : null)));

  /** Responder vai à API, não ao web: só a conexão impede. */
  const impedeResponder = (i: ItemDoAgora) => (conta.semRede || i.esperaConexao ? SEM_REDE_PARA_RESPONDER : null);

  const { todos, itens } = oQueEspera({ lido, conta, bancada: p.bancada, telas: p.telas, comSessoes: p.comSessoes });
  const nomeDaLinha = (slug: string | null) => (slug === null ? "" : (linhas.find((l) => l.slug === slug)?.nome ?? ""));
  const daLista: EstadoDaLista | "fora" = itens.length ? "lista" : eu ? estadoDaLista(lido, 0) : conta.fase === "fora" || conta.fase === "entrando" ? "fora" : conta.semRede ? "sem-rede" : conta.recado ? "erro" : "carregando";
  const ler = () => {
    p.respostas.esquecerRecusas();
    void (eu ? p.leitura.ler(eu) : p.conta.atualizar());
  };

  if (p.passada) {
    return <TelaUmaPorVez passada={p.passada} itens={itens} agora={() => p.bancada.agora()} nomeDaLinha={nomeDaLinha} pode={pode} levar={levar} sair={() => p.mudarPassada(null)} />;
  }
  if (fechando) {
    const fechadoEm = lido.hoje.valor?.fechadoEm ?? null;
    const daNova = p.nova && eu ? { cartoes: <CartoesNoFecho lido={lido} eu={eu} andamentos={andamentos} d={p.dosCartoes} semRede={conta.semRede} />, fechadoAs: fechadoEm === null ? null : vistoAs(fechadoEm, agora) } : {};
    return <FecharODia bancada={p.bancada} telas={p.telas} semWeb={semWeb} abrirNoWeb={() => void abrirNoWeb("/meu-dia?fechar=1")} sair={() => setFechando(false)} {...daNova} />;
  }

  const comecarPassada = () => p.mudarPassada({ uma: new UmaPorVez(itens), comecou: p.bancada.agora(), acabou: null });
  const doDia: Partes = { lido, conta, agora, semWeb, abrirLink: (url) => void abrir(url), abrirNoWeb: (rota) => void abrirNoWeb(rota) };
  if (p.nova) {
    return (
      <AgoraNovo
        estado={daLista}
        itens={itens}
        todos={todos}
        sessoes={p.comSessoes ? p.bancada.sessoes() : null}
        lido={lido}
        conta={conta}
        agora={agora}
        semEndereco={base === null}
        dia={doDia}
        nomeDaLinha={nomeDaLinha}
        pode={pode}
        impedeResponder={impedeResponder}
        respostas={p.respostas}
        dosCartoes={p.dosCartoes}
        andamentos={andamentos}
        levar={(i) => void levar(i)}
        irParaSessao={p.irParaSessao}
        escolher={(l) => p.conta.escolher(l)}
        ler={ler}
        entrar={p.entrar}
        umaPorVez={comecarPassada}
        fecharODia={() => setFechando(true)}
      />
    );
  }

  const cheio = primario(itens.filter((i) => pode(i) === null));
  const linha = (i: ItemDoAgora) => {
    const impede = pode(i);
    return (
      <li key={i.id} className="agora-item" data-item={i.id}>
        <span className="agora-textos">
          <strong className="uma-linha" title={i.titulo}>
            {i.titulo}
          </strong>
          <span className="explica uma-linha" title={i.apoio}>
            {i.apoio}
          </span>
        </span>
        <span className="agora-linha-do-item uma-linha explica">{seletorAparece(linhas) ? nomeDaLinha(i.linha) : ""}</span>
        <button type="button" className={i.id === cheio ? "primario" : "secundario"} disabled={impede !== null} title={impede ?? undefined} aria-label={`${i.verbo}: ${i.titulo}`} onClick={() => void levar(i)}>
          {i.verbo}
        </button>
      </li>
    );
  };
  const blocos =
    itens.length > LIMITE_DA_LISTA
      ? agrupar(itens).map((g) => ({ chave: g.rotulo, rotulo: `${g.rotulo}, ${g.itens.length}`, itens: abertos.has(g.rotulo) ? g.itens : g.aVista, escondidos: g.itens.length - g.aVista.length }))
      : porEtapa(itens).map((e) => ({ chave: e.etapa, rotulo: ROTULO_DA_ETAPA[e.etapa], itens: e.itens, escondidos: 0 }));

  return (
    <div className="pagina agora" data-pagina="agora" data-estado={daLista}>
      <header className="agora-topo" data-regiao="agora-topo">
        <div className="agora-textos">
          <span className="explica">{dataPorExtenso(agora)}</span>
          <h1 className="uma-linha">{TITULO[daLista] ?? titulo(itens.length)}</h1>
        </div>
        <div className="agora-acoes">
          {seletorAparece(linhas) ? (
            <select className="campo agora-seletor" aria-label="Linha" value={escolha} onChange={(e) => p.conta.escolher(e.target.value)}>
              <option value={TODAS}>Todas as linhas</option>
              {linhas.map((l) => (
                <option key={l.slug} value={l.slug}>
                  {l.nome}
                </option>
              ))}
            </select>
          ) : null}
          <button type="button" className="secundario" data-regiao="agora-uma" disabled={!itens.length} onClick={comecarPassada}>
            Uma por vez
          </button>
          <button type="button" className="secundario" data-regiao="agora-fechar" onClick={() => setFechando(true)}>
            Fechar o dia
          </button>
        </div>
      </header>
      <div className="agora-aviso" data-regiao="agora-aviso">
        <Aviso lido={lido} conta={conta} agora={agora} semWeb={base === null} />
        <button type="button" className="ligacao" disabled={conta.fase !== "dentro"} onClick={ler}>
          Ler de novo
        </button>
      </div>
      <div className="agora-dia" data-regiao="agora-dia">
        <Dia {...doDia} />
      </div>
      <div className="agora-lista" data-regiao="agora-lista" data-rolagem="agora" aria-busy={daLista === "carregando"}>
        {daLista === "lista" ? (
          <>
            {blocos.map((b) => (
              <section key={b.chave}>
                <h2 className="agora-etapa">
                  <span>{b.rotulo}</span>
                  {b.escondidos > 0 ? (
                    <button type="button" className="ligacao" onClick={() => setAbertos((x) => new Set(x.has(b.chave) ? [...x].filter((y) => y !== b.chave) : [...x, b.chave]))}>
                      {abertos.has(b.chave) ? "Ver menos" : `Ver mais ${b.escondidos}`}
                    </button>
                  ) : null}
                </h2>
                <ul>{b.itens.map(linha)}</ul>
              </section>
            ))}
          </>
        ) : daLista === "carregando" ? (
          <div className="agora-esqueleto" role="status" aria-label="Lendo o que espera você">
            {[0, 1, 2].map((n) => (
              <span key={n} />
            ))}
          </div>
        ) : (
          <EstadoDaTela {...VAZIOS[daLista]} acao={daLista === "fora" ? { rotulo: "Entrar", fazer: p.entrar } : daLista === "sem-rede" || daLista === "erro" ? { rotulo: "Tentar de novo", fazer: ler } : undefined} />
        )}
        <p className="agora-fora explica">{foraDaLinha(todos, escolha, linhas)}</p>
      </div>
    </div>
  );
}

/** Uma linha só, sempre no lugar: o que falhou, ou a hora da leitura. */
function Aviso(p: Parameters<typeof avisoDaLeitura>[0]) {
  const { texto, alerta } = avisoDaLeitura(p);
  return (
    <span className={alerta ? "uma-linha alerta-texto" : "uma-linha explica"} role="status" title={texto}>
      {texto}
    </span>
  );
}

/** As duas caixas não mudam de tamanho. */
function Dia(p: Partes) {
  return celulasDoDia(p).map((c, n) => (
    <section key={n} className="agora-caixa" data-regiao={n ? "agora-caixa-2" : "agora-caixa-1"} aria-label={c.rotulo}>
      <span className="agora-textos">
        <span className="rotulo-de-campo">{c.rotulo.toUpperCase()}</span>
        <strong className="uma-linha" title={c.forte}>
          {c.forte}
        </strong>
        <span className="explica uma-linha" title={c.dica ?? c.apoio}>
          {c.apoio}
        </span>
      </span>
      {c.acao ? (
        <button type="button" className="secundario" aria-label={c.acao.nome} disabled={!c.acao.fazer} title={c.acao.fazer ? undefined : (p.semWeb ?? undefined)} onClick={() => c.acao?.fazer?.()}>
          {c.acao.rotulo}
        </button>
      ) : null}
    </section>
  ));
}
