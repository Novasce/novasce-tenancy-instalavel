// O Agora na cara nova: as sessões, o que espera a pessoa e os cartões numa tela só. Só muda
// a forma: as leituras, a ordem, os botões e o que cada um faz vêm de quem chama, iguais aos
// de hoje. O que muda de conteúdo tem a altura guardada; o que cresce fica no fim.
import { useState } from "react";
import { aVista, cartoesDoTenancy, casaDe, doMeu, foraDaLinha, primario, visiveis, type Andamento, type EstadoDaLista, type ItemDoAgora, type Lido, type Meu, type Respostas } from "@novasce/agora";
import { seletorAparece, TODAS, type EstadoDaConta } from "@novasce/tenancy";
import { ROTULO_DO_ESTADO, type EstadoDaSessao, type SessaoDaBancada } from "../bancada/bancada";
import { ehMotor, NOME_DA_IA } from "../bancada/modelo";
import { EstadoDaTela } from "../casca/estado";
import { Frequencia } from "../cara/Frequencia";
import "../cara/agora.css";
import { aLinhaDo, BotoesDoCartao, useElos, type DosCartoes } from "./cartoes";
import { frasesDoAgora, resumoDaLista, TRABALHA } from "./frase";
import { avisoDaLeitura, celulasDoDia, dataPorExtenso, VAZIOS, type Partes } from "./partes";
import { andamentoDe, Apoio, Botoes } from "./respostas";

/** Quantas linhas a lista mostra sem a pessoa pedir; a altura delas fica guardada em todo estado. */
export const LINHAS_A_VISTA = 5;
/** O resto das sessões está no menu. */
const SESSOES_A_VISTA = 6;
const LINHA_DO_FIO = 25;

const ASSUNTO: Record<ItemDoAgora["tipo"], string> = {
  mesclar: "Sessão",
  pergunta: "Sessão",
  sessao: "Sessão",
  dinheiro: "Financeiro",
  mensagem: "Mensagem",
  chamado: "Suporte",
  folga: "Time",
  enquete: "Enquete",
  envio: "Envio",
  destravou: "Envio",
  review: "Review",
  cartao: "Quadro",
};
const assunto = (i: ItemDoAgora) => (i.id === "hoje-funil" ? "Comercial" : ASSUNTO[i.tipo]);

const situacao = (s: SessaoDaBancada): EstadoDaSessao => (s.terminal || s.estado === "encerrando" ? s.estado : "encerrada");
const rotulo = (e: EstadoDaSessao) => (e === "pediu-permissao" ? "pergunta" : ROTULO_DO_ESTADO[e]);

export function AgoraNovo(p: {
  estado: EstadoDaLista | "fora";
  itens: ItemDoAgora[];
  todos: ItemDoAgora[];
  /** As sessões deste computador, na ordem da pessoa; null sem o modo avançado. */
  sessoes: SessaoDaBancada[] | null;
  lido: Lido;
  conta: EstadoDaConta;
  agora: number;
  semEndereco: boolean;
  dia: Partes;
  nomeDaLinha: (slug: string | null) => string;
  pode: (i: ItemDoAgora) => string | null;
  /** O que impede de responder daqui, ou null. */
  impedeResponder: (i: ItemDoAgora) => string | null;
  respostas: Respostas;
  dosCartoes: DosCartoes;
  andamentos: ReadonlyMap<string, Andamento>;
  levar: (i: ItemDoAgora) => void;
  irParaSessao: (id: string) => void;
  escolher: (linha: string) => void;
  ler: () => void;
  entrar: () => void;
  umaPorVez: () => void;
  fecharODia: () => void;
}) {
  const [inteira, setInteira] = useState(false);
  const { estado, itens, conta } = p;
  const { eu, linhas, escolha } = conta;
  const estados = p.sessoes?.map(situacao) ?? null;
  const daqui = itens.filter((i) => i.local).length;
  const { primeira, segunda } = frasesDoAgora({ estado, itens: itens.length, daqui, sessoes: estados });
  const data = `${dataPorExtenso(p.agora)}.`;
  const aviso = avisoDaLeitura({ lido: p.lido, conta, agora: p.agora, semWeb: p.semEndereco });
  const cheio = primario(itens.filter((i) => p.pode(i) === null && !i.respostas.length));
  const escondidos = Math.max(0, itens.length - LINHAS_A_VISTA);
  const elos = useElos(p.dosCartoes.elos).filter((e) => e.pessoa === eu?.id);
  const meus = new Map((eu ? (p.lido.meus.valor ?? []) : []).map((c) => [`meu-${c.id}`, c]));
  const daLeitura = eu ? cartoesDoTenancy(p.lido, eu) : [];
  const voltaram = daLeitura.filter((i) => i.id.startsWith("voltou-"));
  // O que voltou da Review é da pessoa e também vem nos dela: aparece uma vez, com a orientação.
  const dela = (i: ItemDoAgora): Meu | undefined => meus.get(i.id.replace(/^voltou-/, "meu-"));
  const jaEstao = new Set(voltaram.map((i) => dela(i)?.id));
  const abertos = eu ? [...meus.values()].filter((c) => !jaEstao.has(c.id)).map((c) => doMeu(c, { casa: casaDe(eu), vistoEm: p.lido.meus.lidoEm, semConexao: p.lido.meus.estado === "rede", agora: p.agora })) : [];
  const emTodas = [...voltaram, ...abertos, ...daLeitura.filter((i) => !voltaram.includes(i))];
  const naLinha = visiveis(emTodas, escolha);
  const daPessoa = naLinha.flatMap((i) => (i.id.startsWith("meu-") ? [dela(i)!] : []));
  const mostra = new Set(aVista(daPessoa, new Set(elos.map((e) => e.cartao))).map((c) => `meu-${c.id}`));
  // Os grupos, e dentro de cada um a ordem da leitura: começar um cartão não o muda de lugar.
  const cartoes = emTodas.filter((i) => naLinha.includes(i) && (!i.id.startsWith("meu-") || mostra.has(i.id)));
  const maisNoQuadro = daPessoa.length > mostra.size;

  const linha = (i: ItemDoAgora, comAssunto: boolean) => {
    const impede = p.pode(i);
    const andamento = andamentoDe(i, p.andamentos);
    return (
      <li key={i.id} className={i.respostas.length ? "cn-linha cn-responde" : "cn-linha"} data-item={comAssunto ? i.id : undefined} data-cartao={comAssunto ? undefined : i.id}>
        <span className="cn-assunto">{comAssunto ? assunto(i) : ""}</span>
        <span className="cn-textos">
          <strong className="uma-linha" title={i.titulo}>
            {i.titulo}
          </strong>
          <Apoio item={i} andamento={andamento} classe="cn-apoio uma-linha" />
        </span>
        <span className="cn-da-linha uma-linha">{seletorAparece(linhas) ? p.nomeDaLinha(i.linha) : ""}</span>
        {i.respostas.length ? (
          <Botoes item={i} andamento={andamento} respostas={p.respostas} impedeResponder={p.impedeResponder(i)} impedeAbrir={impede} abrir={() => p.levar(i)} />
        ) : (
          <button type="button" className={comAssunto && i.id === cheio ? "primario" : "secundario"} disabled={impede !== null} title={impede ?? undefined} aria-label={`${i.verbo}: ${i.titulo}`} onClick={() => p.levar(i)}>
            {i.verbo}
          </button>
        )}
      </li>
    );
  };

  const linhaDoMeu = (i: ItemDoAgora, c: Meu) => {
    const l = aLinhaDo({ c, eu: eu!, apoio: i.apoio, elo: elos.find((e) => e.cartao === c.id), andamentos: p.andamentos, comSessoes: p.sessoes !== null, d: p.dosCartoes, impedeResponder: p.impedeResponder(i), impedeAbrir: p.pode(i), abrir: () => p.levar(i), irParaSessao: p.irParaSessao });
    return (
      <li key={i.id} className="cn-linha cn-responde cn-meu" data-cartao={i.id}>
        <span className="cn-assunto" />
        <span className="cn-textos">
          <strong className="uma-linha" title={i.titulo}>
            {i.titulo}
          </strong>
          <span className={l.alerta ? "cn-apoio uma-linha alerta-texto" : "cn-apoio uma-linha"} role="status" title={l.texto}>
            {l.texto}
          </span>
        </span>
        <span className="cn-da-linha uma-linha">{seletorAparece(linhas) ? p.nomeDaLinha(i.linha) : ""}</span>
        <BotoesDoCartao titulo={i.titulo} fase={l.fase} botoes={l.botoes} />
      </li>
    );
  };

  return (
    <div className="cara cn-agora" data-pagina="agora" data-estado={estado} data-rolagem="agora">
      <div className="cn-miolo">
        <header className="cn-topo" data-regiao="agora-topo">
          <h1>
            <span className="uma-linha">
              {primeira[0]}
              <em>{primeira[1]}</em>
              {primeira[2]}
            </span>
            <span className="uma-linha cn-segunda">{p.sessoes ? segunda : data}</span>
          </h1>
          <div className="cn-acoes">
            <button type="button" className="secundario" data-regiao="agora-uma" disabled={!itens.length} onClick={p.umaPorVez}>
              Uma por vez
            </button>
            <button type="button" className="secundario" data-regiao="agora-fechar" onClick={p.fecharODia}>
              Fechar o dia
            </button>
          </div>
        </header>

        <div className="cn-aviso" data-regiao="agora-aviso">
          <span className={aviso.alerta ? "uma-linha alerta-texto" : "uma-linha"} role="status" title={aviso.texto}>
            {p.sessoes && !aviso.alerta ? `${data} ${aviso.texto}` : aviso.texto}
          </span>
          {seletorAparece(linhas) ? (
            <select aria-label="Linha" value={escolha} onChange={(e) => p.escolher(e.target.value)}>
              <option value={TODAS}>Todas as linhas</option>
              {linhas.map((l) => (
                <option key={l.slug} value={l.slug}>
                  {l.nome}
                </option>
              ))}
            </select>
          ) : null}
          <button type="button" className="ligacao" disabled={conta.fase !== "dentro"} onClick={p.ler}>
            Ler de novo
          </button>
        </div>

        <div className="cn-dia" data-regiao="agora-dia">
          {celulasDoDia(p.dia).map((c, n) => (
            <section key={n} data-regiao={n ? "agora-caixa-2" : "agora-caixa-1"} aria-label={c.rotulo}>
              <span className="cn-assunto">{c.rotulo}</span>
              <span className="cn-textos">
                <strong className="uma-linha" title={c.forte}>
                  {c.forte}
                </strong>
                <span className="cn-apoio uma-linha" title={c.dica ?? c.apoio}>
                  {c.apoio}
                </span>
              </span>
              {c.acao ? (
                <button type="button" className="secundario" aria-label={c.acao.nome} disabled={!c.acao.fazer} title={c.acao.fazer ? undefined : (p.dia.semWeb ?? undefined)} onClick={() => c.acao?.fazer?.()}>
                  {c.acao.rotulo}
                </button>
              ) : null}
            </section>
          ))}
        </div>

        <Fios sessoes={p.sessoes} estados={estados} lendo={estado === "carregando"} ir={p.irParaSessao} />

        <section className="cn-espera">
          <h2 data-regiao="agora-espera">
            <span className="uma-linha">{resumoDaLista(itens.length, daqui)}</span>
            {escondidos ? (
              <button type="button" className="ligacao" onClick={() => setInteira(!inteira)}>
                {inteira ? "Ver menos" : `Ver mais ${escondidos}`}
              </button>
            ) : null}
          </h2>
          <div className="cn-lista-do-dia" data-regiao="agora-lista" aria-busy={estado === "carregando"}>
            {estado === "lista" ? (
              <ul>{(inteira ? itens : itens.slice(0, LINHAS_A_VISTA)).map((i) => linha(i, true))}</ul>
            ) : estado === "carregando" ? (
              <div className="cn-esqueleto" role="status" aria-label="Lendo o que espera você">
                {[0, 1, 2].map((n) => (
                  <span key={n} />
                ))}
              </div>
            ) : (
              <EstadoDaTela {...VAZIOS[estado]} acao={estado === "fora" ? { rotulo: "Entrar", fazer: p.entrar } : estado === "sem-rede" || estado === "erro" ? { rotulo: "Tentar de novo", fazer: p.ler } : undefined} />
            )}
          </div>
          <p className="cn-fora agora-fora uma-linha">{foraDaLinha(p.todos, escolha, linhas)}</p>
        </section>

        {p.sessoes?.length ? (
          <section>
            <h2 className="cn-parte" data-regiao="agora-sessoes">
              As sessões
            </h2>
            <ul className="cn-grade">
              {p.sessoes.slice(0, SESSOES_A_VISTA).map((s, n) => (
                <Cartao key={s.id} s={s} estado={estados![n]} abrir={() => p.irParaSessao(s.id)} />
              ))}
            </ul>
          </section>
        ) : null}

        <section className="cn-cartoes">
          <h2 className="cn-parte" data-regiao="agora-cartoes">
            Do Quadro
          </h2>
          {cartoes.length ? <ul>{cartoes.map((i) => (dela(i) ? linhaDoMeu(i, dela(i)!) : linha(i, false)))}</ul> : <p className="cn-sem-cartao">{eu ? semCartoes(p.lido, emTodas.length ? (foraDaLinha(daLeitura, escolha, linhas) ?? "Os seus estão em outra linha.") : null) : conta.fase === "fora" || conta.fase === "entrando" ? "Entre para ver os seus cartões." : conta.semRede || conta.recado ? SEM_LEITURA : LENDO_OS_CARTOES}</p>}
          {maisNoQuadro ? <p className="cn-fora">Há mais cartões seus no Quadro.</p> : null}
        </section>
      </div>
    </div>
  );
}

const LENDO_OS_CARTOES = "Lendo os cartões…";
const SEM_LEITURA = "Os cartões não vieram nesta leitura.";

/** Só diz que não há cartão quando as três leituras responderam. `fora`: os que há em outra linha. */
function semCartoes(l: Lido, fora: string | null): string {
  const estados = [l.entregas.estado, l.devolvidas.estado, l.meus.estado];
  if (estados.includes("carregando")) return LENDO_OS_CARTOES;
  if (estados.some((e) => e === "rede" || e === "erro")) return SEM_LEITURA;
  if (estados.includes("sem-acesso")) return "Sem acesso aos cartões da Review.";
  if (fora) return `Nenhum cartão nesta linha. ${fora}`;
  return "Nenhum cartão seu está aberto, nenhum espera o seu aceite e nenhum voltou para você.";
}

/** Um fio por sessão, com o nome e o estado escritos. Sem sessões à vista, um fio só, que acorda enquanto lê. */
function Fios(p: { sessoes: SessaoDaBancada[] | null; estados: EstadoDaSessao[] | null; lendo: boolean; ir: (id: string) => void }) {
  const aVista = p.sessoes?.slice(0, SESSOES_A_VISTA) ?? [];
  if (!aVista.length) {
    return (
      <div className="cn-fios cn-um-fio" data-regiao="agora-fios">
        <Frequencia acordados={[p.lendo]} altura={2 * LINHA_DO_FIO} />
      </div>
    );
  }
  return (
    <div className="cn-fios" data-regiao="agora-fios">
      <ul aria-label="O que cada sessão faz agora">
        {aVista.map((s, n) => {
          const e = p.estados![n];
          return (
            <li key={s.id}>
              <button type="button" aria-label={`Abrir a sessão ${s.nome}, ${rotulo(e)}`} onClick={() => p.ir(s.id)}>
                <span className="uma-linha">{s.nome}</span>
                <span className="cn-situacao" data-estado={e}>
                  {rotulo(e)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Frequencia acordados={aVista.map((_, n) => TRABALHA.has(p.estados![n]))} altura={aVista.length * LINHA_DO_FIO} />
    </div>
  );
}

function Cartao(p: { s: SessaoDaBancada; estado: EstadoDaSessao; abrir: () => void }) {
  const { s, estado } = p;
  const quem = ehMotor(s.programa) ? NOME_DA_IA[s.programa] : s.programa === "comando" ? "Comando" : "Terminal";
  return (
    <li className="cn-cartao" data-sessao-do-agora={s.id}>
      <strong className="uma-linha" title={s.nome}>
        {s.nome}
      </strong>
      <span className="cn-situacao" data-estado={estado}>
        {estado === "terminal" ? "aberto" : rotulo(estado)}
      </span>
      <p title={s.ultimaFala}>{s.ultimaFala ?? ""}</p>
      <span className="cn-assunto">{quem}</span>
      <button type="button" className="secundario" aria-label={`Abrir a sessão ${s.nome}`} onClick={p.abrir}>
        {estado === "pediu-permissao" ? "Responder" : "Abrir"}
      </button>
    </li>
  );
}
