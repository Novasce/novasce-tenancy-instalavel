// Os cérebros e as habilidades, na cara nova: duas abas de uma página só. Tudo sai do disco, e
// a página só grava no Instalar da folha.
import { useCallback, useState } from "react";
import { habilidadesDoAplicativo } from "@novasce/habilidades";
import type { Motor } from "@novasce/pastas";
import type { Bancada } from "../bancada/bancada";
import type { Cerebro } from "../bancada/cerebros";
import { NOME_DA_IA } from "../bancada/modelo";
import { Frequencia } from "../cara/Frequencia";
import { EstadoDaTela } from "../casca/estado";
import { useBancada } from "../casca/usar";
import { contar, useLeitura, useUmaPorVez } from "../pastas/comum";
import "../feitos/feitos.css";
import "./cerebros.css";
import { lerAgentes, type Agente } from "./agentes";
import { FolhaDoAgente, quandoDe } from "./folha-do-agente";
import { FolhaDeInstalar, FolhaDeUsar, FolhaDeVer, MOTORES, nomeDe, quantasNotas, quantosPassos, type Escolhida } from "./folhas";
import { comTil, emLista, lerCerebros, noCerebro, type CerebroLido } from "./ler";
import type { Rotinas } from "../rotinas/estado";
import { abrirNoCerebro, type Entregar } from "./usar";

type Aba = "cerebros" | "habilidades";
type Frase = [antes: string, destaque: string, depois: string, segunda: string];

const DO_APLICATIVO = "aplicativo";
const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function fraseDe(aba: Aba, lidos: CerebroLido[] | null, quantas: number): Frase {
  const segunda = (t: string) => (lidos ? t : "Lendo as pastas.");
  const espacos = (lidos ?? []).filter((l) => !l.c.pessoal).length;
  const com = (lidos ?? []).filter((l) => "habilidades" in l.habilidades && l.habilidades.habilidades.length).length;
  return aba === "cerebros"
    ? ["Os seus ", "cérebros", ".", segunda(espacos ? `O Pessoal e ${contar(espacos, "espaço de trabalho", "espaços de trabalho")}, neste computador.` : "Só o Pessoal, neste computador.")]
    : ["O que a sua IA ", "sabe fazer", ".", segunda(quantas ? `${contar(quantas, "habilidade", "habilidades")} em ${contar(com, "cérebro", "cérebros")}.` : "Nenhuma nos seus cérebros ainda. O aplicativo leva algumas para instalar.")];
}

export function PaginaDosCerebros(p: { bancada: Bancada; rotinas: Rotinas; entregar: Entregar; irParaSessao: (id: string) => void; semRelogio?: boolean }) {
  useBancada(p.bancada);
  const ler = useCallback(async () => {
    const lidos = await lerCerebros(p.bancada);
    return { lidos, agentes: await lerAgentes(p.bancada, lidos, p.rotinas.ver()) };
  }, [p.bancada, p.rotinas]);
  const [leitura, reler] = useLeitura(ler, p.semRelogio);
  const [aba, setAba] = useState<Aba>("cerebros");
  const [de, setDe] = useState("");
  const [folha, setFolha] = useState<({ qual: "ver" | "instalar" | "usar" } & Escolhida) | null>(null);
  const [levando, setLevando] = useState<Agente | null>(null);
  const lidos = leitura.fase === "pronta" ? leitura.valor.lidos : null;
  const agentes = leitura.fase === "pronta" ? leitura.valor.agentes : [];
  const quantas = (lidos ?? []).reduce((n, l) => n + ("habilidades" in l.habilidades ? l.habilidades.habilidades.length : 0), 0);
  const [antes, destaque, depois, segunda] = fraseDe(aba, lidos, quantas);
  const fechar = () => setFolha(null);
  return (
    <div className="cara cn-pg" data-pagina="cerebros" data-rolagem="cerebros">
      <div className="cn-miolo">
        <header className="cn-pg-topo" data-regiao="cerebros-topo">
          <h1>
            <span className="uma-linha">
              {antes}
              <em>{destaque}</em>
              {depois}
            </span>
            <span className="uma-linha cn-segunda" title={segunda}>
              {segunda}
            </span>
          </h1>
        </header>
        <div className="cn-pg-abas" role="tablist" aria-label="Cérebros e habilidades" data-regiao="cerebros-abas">
          {([["cerebros", "Cérebros", lidos?.length ?? 0], ["habilidades", "Habilidades", quantas]] as const).map(([id, rotulo, n]) => (
            <button key={id} type="button" role="tab" data-aba={id} aria-selected={aba === id} aria-label={`Aba ${rotulo}`} className={aba === id ? "chip ativo" : "chip"} onClick={() => setAba(id)}>
              {rotulo}
              <span className="cn-pg-numero cn-cb-numero">{n || ""}</span>
            </button>
          ))}
        </div>
        <div className="cn-pg-fio">
          <Frequencia acordados={[leitura.fase === "carregando"]} altura={18} />
        </div>
        {!lidos ? (
          <div className="cn-pg-corpo">
            {leitura.fase === "erro" ? (
              <EstadoDaTela estado="erro" titulo="Não deu para ler os cérebros" texto={`${leitura.motivo}.`} acao={{ rotulo: "Ler de novo", fazer: reler }} />
            ) : (
              <EstadoDaTela estado="carregando" titulo="Lendo as pastas" texto="Os cérebros e as habilidades saem do disco deste computador." />
            )}
          </div>
        ) : aba === "cerebros" ? (
          <AbaDosCerebros
            {...p}
            lidos={lidos}
            verHabilidades={(c) => {
              setDe(c.raiz);
              setAba("habilidades");
            }}
          />
        ) : (
          <AbaDasHabilidades bancada={p.bancada} lidos={lidos} agentes={agentes} de={de} mudarDe={setDe} abrir={setFolha} levar={setLevando} />
        )}
      </div>
      {folha?.qual === "ver" ? <FolhaDeVer {...folha} bancada={p.bancada} fechar={fechar} /> : null}
      {folha?.qual === "instalar" && lidos ? <FolhaDeInstalar {...folha} bancada={p.bancada} cerebros={lidos.map((l) => l.c)} fechar={fechar} mudou={reler} /> : null}
      {levando && lidos ? <FolhaDoAgente agente={levando} cerebros={lidos.map((l) => l.c)} bancada={p.bancada} rotinas={p.rotinas} fechar={() => setLevando(null)} mudou={reler} /> : null}
      {folha?.qual === "usar" && folha.de ? <FolhaDeUsar h={folha.h} de={folha.de} bancada={p.bancada} entregar={p.entregar} irParaSessao={p.irParaSessao} fechar={fechar} /> : null}
    </div>
  );
}

function AbaDosCerebros(p: { bancada: Bancada; irParaSessao: (id: string) => void; lidos: CerebroLido[]; verHabilidades: (c: Cerebro) => void }) {
  const [ia, setIa] = useState<Motor>("claude");
  const [ocupado, umaPorVez] = useUmaPorVez(p.bancada);
  const home = p.bancada.mao.arquivos.home();
  const abrir = (c: Cerebro) =>
    umaPorVez(async () => {
      const s = await abrirNoCerebro(p.bancada, ia, c);
      if (s) p.irParaSessao(s.id);
    });
  return (
    <>
      <div className="cn-pg-barra" data-regiao="cerebros-barra">
        <div className="cn-pg-filtros" role="radiogroup" aria-label="Abrir a sessão com">
          {MOTORES.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={ia === m} className={ia === m ? "chip ativo" : "chip"} onClick={() => setIa(m)}>
              {NOME_DA_IA[m]}
            </button>
          ))}
        </div>
        <span className="cn-pg-fraco">A IA da sessão que você abrir aqui</span>
      </div>
      <div className="cn-pg-corpo cn-cb-corpo" data-regiao="cerebros-corpo">
        <ul className="cn-pg-lista">
          {p.lidos.map((l) => {
            const onde = comTil(l.c.raiz, home);
            const notas = "falhou" in l.notas ? `As notas não se contaram (${l.notas.falhou})` : l.existe ? quantasNotas(l.notas.n, l.notas.aoMenos) : "A pasta ainda não existe";
            const habilidades = "falhou" in l.habilidades ? "as habilidades não se leram" : contar(l.habilidades.habilidades.length, "habilidade", "habilidades");
            const comeca = `A sessão começa em ${onde}. ${l.regras.length ? `Regras para a IA: ${emLista(l.regras)}.` : "Sem arquivo de regras para a IA."}`;
            return (
              <li key={l.c.raiz} className="cn-pg-linha cn-cb-linha" data-cerebro={l.c.nome}>
                <span className="cn-pg-textos">
                  <strong className="uma-linha" title={l.c.nome}>
                    {l.c.nome}
                  </strong>
                  <span className="cn-pg-apoio uma-linha" data-regiao="conta-do-cerebro" title={`${notas}, ${habilidades}`}>
                    {notas}, {habilidades}
                  </span>
                  <span className="cn-pg-fraco uma-linha" title={comeca}>
                    {comeca}
                  </span>
                </span>
                <button type="button" className="secundario" aria-label={`Habilidades: ${l.c.nome}`} onClick={() => p.verHabilidades(l.c)}>
                  Habilidades
                </button>
                <button type="button" className="secundario" aria-label={`Abrir uma sessão: ${l.c.nome}`} disabled={ocupado} onClick={() => void abrir(l.c)}>
                  Abrir uma sessão
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="cn-pg-pe" data-o-que-le>
        O que cada um lê: a sessão começa na pasta do cérebro em que você a abre, e a IA procura ali. O Tenancy não tranca as outras pastas: se você pedir, ou se ela decidir procurar, a IA alcança o que a sua conta alcança neste computador, o seu Pessoal também. Quem pergunta antes, quando pergunta, é a ferramenta.
      </p>
    </>
  );
}

function AbaDasHabilidades(p: { bancada: Bancada; lidos: CerebroLido[]; agentes: Agente[]; levar: (a: Agente) => void; de: string; mudarDe: (raiz: string) => void; abrir: (f: { qual: "ver" | "instalar" | "usar" } & Escolhida) => void }) {
  const [busca, setBusca] = useState("");
  const procura = semAcento(busca.trim());
  const doAplicativo = habilidadesDoAplicativo(p.bancada.mao.sistema);
  const grupos = [
    ...p.lidos.map(({ c, habilidades: h }) => ({ id: c.raiz, nome: c.nome, de: c as Cerebro | null, falhou: "falhou" in h ? h.falhou : null, cortou: "cortou" in h && h.cortou, lista: "habilidades" in h ? h.habilidades : [] })),
    { id: DO_APLICATIVO, nome: "Com o aplicativo", de: null, falhou: null, cortou: false, lista: doAplicativo },
  ];
  // O filtro de um cérebro que saiu da lista não esconde os outros.
  const de = grupos.some((g) => g.id === p.de) ? p.de : "";
  const vistos = grupos
    .filter((g) => !de || g.id === de)
    .map((g) => ({ ...g, lista: g.lista.filter((h) => !procura || semAcento([h.pasta, nomeDe(h), h.lida.frase].join(" ")).includes(procura)) }))
    .filter((g) => !procura || g.lista.length);
  const agentes = p.agentes.filter((a) => (!de || a.de.raiz === de) && (!procura || semAcento([a.h.pasta, nomeDe(a.h), a.h.lida.frase].join(" ")).includes(procura)));
  /** Em que cérebros ela já está, igual. */
  const jaEsta = (pasta: string, texto: string | null) => p.lidos.filter((l) => "habilidades" in l.habilidades && l.habilidades.habilidades.some((h) => h.pasta === pasta && h.texto === texto)).map((l) => noCerebro(l.c));
  return (
    <>
      <div className="cn-pg-barra cn-hb-barra" data-regiao="cerebros-barra">
        <input className="campo" type="search" aria-label="Procurar uma habilidade" placeholder="Procurar pelo nome ou pela frase" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select className="campo" aria-label="De qual cérebro" value={de} onChange={(e) => p.mudarDe(e.target.value)}>
          <option value="">Todos os cérebros</option>
          {grupos.map((g) => (
            <option key={g.id} value={g.id}>
              {g.nome}
            </option>
          ))}
        </select>
      </div>
      <div className="cn-pg-corpo cn-cb-corpo" data-regiao="cerebros-corpo">
        {vistos.length ? (
          <>
            {vistos.map((g) => (
              <section key={g.id} aria-label={g.nome} data-grupo={g.nome}>
                <h2 className="cn-pg-dia uma-linha">{g.nome}</h2>
                {g.falhou || !g.lista.length ? <p className="cn-pg-fraco cn-hb-nada">{g.falhou ? `Não deu para ler: ${g.falhou}.` : "Nenhuma habilidade aqui ainda."}</p> : null}
                <ul>
                  {g.lista.map((h) => {
                    const nome = nomeDe(h);
                    const ja = g.de ? [] : jaEsta(h.pasta, h.texto);
                    const estado = h.lida.aviso ?? `${quantosPassos(h.lida.passos.length)}.${ja.length ? ` Já está ${emLista(ja)}.` : ""}`;
                    const semDestino = p.lidos.filter((l) => l.c.raiz !== g.de?.raiz).length === 0;
                    const naoInstala = h.naoInstala ?? (semDestino ? "Não há outro cérebro para receber." : null);
                    const escolhida = { h, de: g.de };
                    return (
                      <li key={h.pasta} className="cn-pg-linha cn-hb-linha" data-habilidade={h.pasta} data-torta={h.lida.aviso ? "" : undefined}>
                        <span className="cn-pg-textos">
                          <strong className="uma-linha" title={nome}>
                            {nome}
                          </strong>
                          <span className="cn-pg-apoio uma-linha" title={h.lida.frase}>
                            {h.lida.frase || "Sem uma frase que diga o que ela faz."}
                          </span>
                          <span className="cn-pg-fraco uma-linha" data-regiao="estado-da-habilidade" title={estado}>
                            {estado}
                          </span>
                        </span>
                        <button type="button" className="secundario" aria-label={`Ver: ${nome}`} onClick={() => p.abrir({ qual: "ver", ...escolhida })}>
                          Ver
                        </button>
                        <button type="button" className="secundario" aria-label={`Instalar: ${nome}`} disabled={naoInstala !== null} title={naoInstala ?? "Põe uma cópia em outro cérebro seu."} onClick={() => p.abrir({ qual: "instalar", ...escolhida })}>
                          Instalar
                        </button>
                        <button type="button" className="secundario" aria-label={`Usar: ${nome}`} disabled={!g.de || h.naoUsa !== null} title={!g.de ? "Instale num cérebro para usar." : (h.naoUsa ?? "Pede à IA que use esta habilidade, numa sessão deste cérebro.")} onClick={() => p.abrir({ qual: "usar", ...escolhida })}>
                          Usar
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {g.cortou ? <p className="cn-pg-fraco cn-hb-nada">Há mais habilidades nesta pasta do que cabem aqui.</p> : null}
              </section>
            ))}
            {agentes.length || (!de && !procura) ? (
              <section aria-label="Agentes guardados" data-agentes>
                <h2 className="cn-pg-dia uma-linha">Agentes guardados, feitos para um cliente, prontos para o próximo</h2>
                {agentes.length ? null : <p className="cn-pg-fraco cn-hb-nada">Nenhum ainda. Um agente é uma habilidade que uma rotina do mesmo cérebro chama pelo nome.</p>}
                <ul>
                  {agentes.map((a) => {
                    const nome = nomeDe(a.h);
                    const nasceu = `Nasceu ${noCerebro(a.de)}. ${a.rotinas.map(quandoDe).join("; ")}.`;
                    const naoVai = a.h.naoInstala ?? (p.lidos.length < 2 ? "Não há outro cérebro para receber." : null);
                    return (
                      <li key={`${a.de.raiz}/${a.h.pasta}`} className="cn-pg-linha cn-hb-linha cn-ag-linha" data-agente={a.h.pasta}>
                        <span className="cn-pg-textos">
                          <strong className="uma-linha" title={nome}>
                            {nome}
                          </strong>
                          <span className="cn-pg-apoio uma-linha" title={a.h.lida.frase}>
                            {a.h.lida.frase || "Sem uma frase que diga o que ele faz."}
                          </span>
                          <span className="cn-pg-fraco uma-linha" title={nasceu}>
                            {nasceu}
                          </span>
                        </span>
                        <button type="button" className="secundario" aria-label={`Usar em outro cliente: ${nome}, ${a.de.nome}`} disabled={naoVai !== null} title={naoVai ?? "Leva as instruções e a hora, sem levar dado."} onClick={() => p.levar(a)}>
                          Usar em outro cliente
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </>
        ) : (
          <EstadoDaTela estado="vazio" titulo="Nenhuma com essas palavras" texto="A busca olha o nome e a frase de cada habilidade." />
        )}
      </div>
      <p className="cn-pg-pe">Uma habilidade é um passo a passo escrito num arquivo, em .agents/skills/, dentro do cérebro. Nada se instala sozinho, e instalar nunca grava por cima. As que uma ferramenta guarda na pasta da conta dela não aparecem aqui.</p>
    </>
  );
}
