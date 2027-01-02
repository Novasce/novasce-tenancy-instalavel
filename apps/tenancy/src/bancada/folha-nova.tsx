// A folha "Nova sessão" do Mac (UC16): onde, qual IA, nome e o comando por trás.
import { useEffect, useMemo, useState } from "react";
import { linhaDaCli, nomeDaPasta, type Bancada, type Programa } from "./bancada";
import type { ContaDoClaude } from "./contas";
import { abrirEmWorktree, perguntaDeWorktree } from "./guardas";
import { CampoDaPasta } from "./campo-da-pasta";
import type { Grupos } from "./grupos";
import { useMudancas } from "../casca/usar";
import { ehMotor, ESFORCOS, modeloVale, NOME_DA_IA, opcoesDoModelo, type EscolhaDoModelo } from "./modelo";
import type { Esforco } from "@novasce/pastas";
import { QuemResponde, type Escolhedor } from "./quem-responde";

type Onde = "brain" | "recentes" | "outra";
const ABAS: { id: Onde; rotulo: string }[] = [
  { id: "brain", rotulo: "brain e repos" },
  { id: "recentes", rotulo: "recentes" },
  { id: "outra", rotulo: "outra pasta" },
];
const IAS: { id: Programa; rotulo: string }[] = [
  { id: "shell", rotulo: "shell" },
  { id: "claude", rotulo: NOME_DA_IA.claude },
  { id: "codex", rotulo: NOME_DA_IA.codex },
  { id: "agy", rotulo: NOME_DA_IA.agy },
  { id: "comando", rotulo: "comando…" },
];
const CLIS = ["claude", "codex", "agy"] as const;
const NENHUM: string[] = [];
type EstadoDaCli = "pronto" | "não instalado" | "conferindo…" | "não respondeu";

/** Memória por IA aberta e quantas cabem bem. A medir num Linux de uso; hoje, os números do Mac. */
export const MB_POR_CLI = 250;
export const CONFORTAVEL = 3;

export function avisoDeMemoria(iasAbertas: number): string | null {
  if (iasAbertas < CONFORTAVEL) return null;
  return `Já há ${iasAbertas} IAs abertas. Com mais uma, são cerca de ${(iasAbertas + 1) * MB_POR_CLI} MB: nesta máquina ela começa a trocar memória com o disco.`;
}

const ESCAPAR = /([ '"\\()[\]{}$&;|<>*?!#~`])/g;

/** `cd <onde> && <o quê>`, como a folha do Mac mostra. */
export function comandoPorTras(o: { pasta: string; home: string; shell: string; programa: Programa; comando?: string; opcoes?: string[]; conta?: ContaDoClaude }): string {
  const casa = o.home.replace(/\/+$/, "");
  const onde =
    o.pasta === casa ? "~" : o.pasta.startsWith(casa + "/") ? "~/" + o.pasta.slice(casa.length + 1).replace(ESCAPAR, "\\$1") : o.pasta.replace(ESCAPAR, "\\$1");
  const oque = linhaDaCli(o) ?? `${o.shell.split("/").pop()} -l`;
  const conta = o.programa === "claude" && o.conta ? `CLAUDE_CONFIG_DIR=${o.conta.pasta.replace(casa + "/", "~/")} ` : "";
  return `cd ${onde} && ${conta}${oque}`;
}

/** Os nomes que o Claude Code entende em qualquer versão; os outros a pessoa escreve. */
const MODELOS_DO_CLAUDE = ["opus", "sonnet", "haiku"];

export function FolhaNova(p: { bancada: Bancada; grupos: Grupos; escuro: boolean; /** A cara nova: a pasta à vista e as outras em botões. */ nova?: boolean; contas?: ContaDoClaude[]; aberta: (id: string) => void; cancelar: () => void; escolhe?: Escolhedor }) {
  const mao = p.bancada.mao;
  const home = mao.arquivos.home();
  const brain = mao.arquivos.brain();
  const [aba, setAba] = useState<Onde>("brain");
  const [pasta, setPasta] = useState(brain);
  const [outra, setOutra] = useState("");
  const [ia, setIa] = useState<Programa>("shell");
  const [comando, setComando] = useState("");
  const [modelo, setModelo] = useState("");
  const [esforco, setEsforco] = useState<Esforco | "">("");
  const [conta, setConta] = useState("");
  /** O que está na folha foi a pessoa que pôs: a sugestão diz isso e não muda nada. */
  const [fixou, setFixou] = useState(false);
  /** O modelo que veio de Usar a sugestão: sai junto quando a pessoa troca de IA. */
  const [modeloSugerido, setModeloSugerido] = useState("");
  const [opcoes, setOpcoes] = useState<string[]>([]);
  const [nome, setNome] = useState("");
  /** O grupo que a pessoa escolheu; null enquanto ela não escolhe, e vale o que a pasta sugere. */
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [filtro, setFiltro] = useState("");
  const [lidos, setRepos] = useState<string[] | null>(null);
  const repos = lidos ?? NENHUM;
  const [todasRecentes, setRecentes] = useState<string[] | null>(null);
  const recentes = (todasRecentes ?? NENHUM).slice(0, 8);
  const [clis, setClis] = useState<Record<string, EstadoDaCli>>({ claude: "conferindo…", codex: "conferindo…", agy: "conferindo…" });
  const [abrindo, setAbrindo] = useState(false);
  const [worktree, setWorktree] = useState<{ texto: string; repo: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    void mao.arquivos.repos().then((r) => vivo && setRepos(r), () => vivo && setRepos(NENHUM));
    void p.bancada.recentes().then((r) => vivo && setRecentes(r), () => vivo && setRecentes(NENHUM));
    for (const c of CLIS) {
      void mao.cli.versao(c).then((r) => {
        if (vivo) setClis((x) => ({ ...x, [c]: "codigo" in r && r.codigo === 0 ? "pronto" : "esgotou" in r ? "não respondeu" : "não instalado" }));
      });
    }
    return () => {
      vivo = false;
    };
  }, [mao]);

  const lugares = useMemo(() => {
    const todos = [brain, ...repos.filter((r) => r !== brain)];
    const f = filtro.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
    return todos.filter((x) => !f || x.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().includes(f)).slice(0, 9);
  }, [brain, repos, filtro]);

  const onde = aba === "outra" ? outra.trim().replace(/^~(?=\/|$)/, home) || (p.nova ? pasta : brain) : pasta;
  const grupos = useMudancas(p.grupos);
  const grupo = escolhido ?? grupos.sugerido(onde, repos) ?? "";
  const ehAgente = ehMotor(ia);
  const contas = p.contas ?? [];
  const contaDaSessao = ia === "claude" ? contas.find((c) => c.pasta === conta) : undefined;
  const modeloRuim = ehAgente && modelo.trim() !== "" && !modeloVale(modelo.trim());
  const escolha: EscolhaDoModelo | undefined = ehAgente && !modeloRuim && (modelo.trim() || esforco) ? { modelo: modelo.trim() || null, esforco: esforco || null } : undefined;
  // O comando por trás mostra só o que a CLI aceita; o aviso aparece ao abrir.
  useEffect(() => {
    let vivo = true;
    if (!ehMotor(ia)) setOpcoes([]);
    else void opcoesDoModelo(mao, ia, escolha).then((r) => vivo && setOpcoes(r.opcoes), () => {});
    return () => {
      vivo = false;
    };
  }, [mao, ia, escolha?.modelo, escolha?.esforco]);
  const pelaPessoa = () => setFixou(true);
  const escolherIa = (nova: Programa) => {
    pelaPessoa();
    if (nova !== ia && modeloSugerido && modelo === modeloSugerido) setModelo("");
    setIa(nova);
  };
  /** O pedido escrito na folha só vai para uma IA: num shell, cada linha dele viraria um comando. */
  const pedidoEscrito = p.escolhe?.pedido.trim() ?? "";
  const semQuemResponda = !!pedidoEscrito && !ehAgente;
  const ausente = ehAgente && clis[ia] === "não instalado";
  const iasAbertas = p.bancada.abertas().filter((s) => s.terminal && ehMotor(s.programa)).length;
  const aviso = ausente
    ? "Esta CLI não está instalada neste computador. A instalação assistida chega com as ferramentas."
    : ehAgente
      ? modeloRuim
        ? "O modelo é um nome só, como o que a CLI mostra, sem espaço."
        : avisoDeMemoria(iasAbertas)
      : semQuemResponda
        ? "O pedido vai para uma IA: use a sugestão ou escolha quem responde. Para abrir sem IA, apague o pedido."
        : null;
  const podeAbrir = !abrindo && !ausente && !modeloRuim && !semQuemResponda && !(ia === "comando" && !comando.trim());

  const pedido = { programa: ia, nome, comando: ia === "comando" ? comando : undefined, escuro: p.escuro, conta: contaDaSessao, escolha, grupo: grupo || undefined };
  // Quem não subiu já virou recado na Bancada; a folha volta a abrir.
  const abrir = async () => {
    if (!podeAbrir) return;
    setAbrindo(true);
    try {
      const pergunta = await perguntaDeWorktree(p.bancada, onde);
      if (pergunta) return setWorktree(pergunta);
      const s = await p.bancada.abrir({ ...pedido, pasta: onde });
      p.aberta(s.id);
      if (pedidoEscrito) void p.escolhe?.entregar(s, pedidoEscrito);
    } catch {
      // o recado já está no pé
    } finally {
      setAbrindo(false);
    }
  };
  const responderWorktree = async (emWorktree: boolean) => {
    if (!worktree) return;
    setAbrindo(true);
    try {
      const s = emWorktree ? await abrirEmWorktree(p.bancada, { ...pedido, repo: worktree.repo }) : await p.bancada.abrir({ ...pedido, pasta: onde });
      // A pergunta volta com o porquê: abrir na mesma pasta é escolha da pessoa, nunca o que sobra.
      if ("erro" in s) return setWorktree({ ...worktree, texto: `${s.erro} Nada abriu. Abrir na mesma pasta?` });
      setWorktree(null);
      p.aberta(s.id);
      if (pedidoEscrito) void p.escolhe?.entregar(s, pedidoEscrito);
    } catch {
      // o recado já está no pé
    } finally {
      setAbrindo(false);
    }
  };

  const nomeCurto = (x: string) => (x === brain ? "Brain" : x.split("/").pop() ?? x);

  const rotuloDaOutra = p.nova ? "escrever o caminho" : "outra pasta";
  /** O filtro, a lista inteira, as recentes e o caminho digitado. Com a cara nova, ficam atrás de "outra pasta". */
  const lugaresDaFolha = (
    <>
      <div className="segmentado" role="tablist" aria-label="Onde">
        {ABAS.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} className={aba === a.id ? "seg ativo" : "seg"} onClick={() => setAba(a.id)}>
            {a.id === "outra" ? rotuloDaOutra : a.rotulo}
          </button>
        ))}
      </div>
      <div className="lugares">
        {aba === "brain" ? (
          <>
            <input className="campo" aria-label="filtrar" placeholder="filtrar: brain, atelie…" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
            <div className="lista-de-lugares">
              {lugares.length ? (
                lugares.map((x) => (
                  <button key={x} type="button" aria-label={nomeCurto(x)} className={x === pasta ? "lugar ativo" : "lugar"} title={p.nova ? x : undefined} onClick={() => setPasta(x)}>
                    <span>{nomeCurto(x)}</span>
                  </button>
                ))
              ) : (
                <p className="explica">{repos.length ? "Nenhum repo com esse nome." : `Sem brain em ${nomeDaPasta(brain, home)}. Escolha a pasta em "${rotuloDaOutra}".`}</p>
              )}
            </div>
          </>
        ) : aba === "recentes" ? (
          <div className="lista-de-lugares">
            {recentes.length ? (
              recentes.map((x) => (
                <button key={x} type="button" aria-label={nomeDaPasta(x, home)} className={x === pasta ? "lugar ativo" : "lugar"} title={p.nova ? x : undefined} onClick={() => setPasta(x)}>
                  <span>{nomeDaPasta(x, home)}</span>
                </button>
              ))
            ) : (
              <p className="explica">Ainda não há sessões anteriores.</p>
            )}
          </div>
        ) : (
          <input className="campo mono" aria-label="pasta" placeholder="~/caminho/da/pasta" value={outra} onChange={(e) => setOutra(e.target.value)} />
        )}
      </div>
    </>
  );

  return (
    <div
      className="pagina folha-nova"
      data-pagina="nova-sessao"
      onKeyDown={(e) => {
        if (e.key === "Escape") p.cancelar();
        if (e.key === "Enter" && !["BUTTON", "TEXTAREA"].includes((e.target as HTMLElement).tagName)) void abrir();
      }}
    >
      <div className="folha">
        <h1>Nova sessão</h1>
        <p className="explica">Uma sessão é uma IA trabalhando numa pasta. Você conversa com ela direto, na CLI.</p>

        <span className="rotulo-de-campo">{p.nova ? "1. onde vai abrir" : "1. onde"}</span>
        {p.nova ? (
          <CampoDaPasta
            mao={mao}
            pasta={onde}
            nome={(x) => (x === brain.replace(/\/+$/, "") ? "Brain" : nomeCurto(x) || x)}
            recentes={todasRecentes}
            repos={lidos}
            escolher={(x) => {
              setPasta(x);
              setAba("brain");
            }}
            outra={lugaresDaFolha}
          />
        ) : (
          <>
            {lugaresDaFolha}
            <p className="vai-abrir">
              <span className="rotulo-de-campo">vai abrir em</span> <span className="mono acento">{nomeDaPasta(onde, home)}</span>
            </p>
          </>
        )}

        {p.escolhe ? (
          <QuemResponde
            {...p.escolhe}
            clis={clis}
            conta={conta}
            contas={contas}
            agora={p.bancada.agora()}
            atual={{ ia, modelo: modelo.trim(), esforco }}
            fixou={fixou}
            usar={(s) => {
              setIa(s.quem);
              setModelo(s.modelo ?? "");
              setModeloSugerido(s.modelo ?? "");
              setEsforco(s.esforco);
              setFixou(false);
            }}
          />
        ) : null}

        <span className="rotulo-de-campo">2. qual ia</span>
        <div className="segmentado" role="radiogroup" aria-label="Qual IA">
          {IAS.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={ia === x.id} className={ia === x.id ? "seg ativo" : "seg"} onClick={() => escolherIa(x.id)}>
              {x.rotulo}
            </button>
          ))}
        </div>
        <div className="comando-livre" data-regiao="escolhas-da-ia">
          {ia === "comando" ? (
            <input className="campo mono" aria-label="comando" placeholder="npm run dev" value={comando} onChange={(e) => setComando(e.target.value)} />
          ) : ehAgente ? (
            <div className="escolhas-da-ia">
              <input
                className="campo"
                aria-label="modelo"
                list="modelos-da-ia"
                placeholder="modelo: o padrão"
                value={modelo}
                onChange={(e) => {
                  pelaPessoa();
                  setModelo(e.target.value);
                }}
              />
              <datalist id="modelos-da-ia">{ia === "claude" ? MODELOS_DO_CLAUDE.map((m) => <option key={m} value={m} />) : null}</datalist>
              <select
                className="campo"
                aria-label="esforço"
                value={esforco}
                onChange={(e) => {
                  pelaPessoa();
                  setEsforco(e.target.value as Esforco | "");
                }}
              >
                <option value="">esforço: o padrão</option>
                {ESFORCOS.map((e) => (
                  <option key={e} value={e}>
                    esforço {e}
                  </option>
                ))}
              </select>
              {ia === "claude" && contas.length ? (
                <select className="campo" aria-label="conta do Claude" value={conta} onChange={(e) => setConta(e.target.value)}>
                  <option value="">conta: a de sempre</option>
                  {contas.map((c) => (
                    <option key={c.pasta} value={c.pasta}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
          ) : null}
        </div>
        <p className="estado-das-clis mono" data-regiao="clis">
          {CLIS.map((c) => `${NOME_DA_IA[c]}: ${clis[c]}`).join(", ")}. A assinatura é sua.
        </p>

        <span className="rotulo-de-campo">nome e grupo</span>
        <div className="nome-da-folha">
          <input className="campo" aria-label="nome" placeholder={nomeDaPasta(onde, home)} value={nome} onChange={(e) => setNome(e.target.value)} />
          <select className="campo" aria-label="grupo" value={grupo} disabled={!grupos.nomes().length} title={grupos.nomes().length ? undefined : "A lista de grupos nasce nos Ajustes."} onChange={(e) => setEscolhido(e.target.value)}>
            <option value="">sem grupo</option>
            {grupos.nomes().map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        <span className="rotulo-de-campo">o comando por trás</span>
        <code className="comando-por-tras" data-regiao="comando">
          {comandoPorTras({ pasta: onde, home, shell: mao.cli.shell(), programa: ia, comando, opcoes, conta: contaDaSessao })}
        </code>

        <div className="aviso-da-folha" data-regiao="aviso-da-folha" aria-live="polite">
          {worktree ? (
            <div className="faixa ambar" data-regiao="worktree">
              <span className="rotulo-da-faixa">worktree</span>
              <span className="texto-da-faixa" title={worktree.texto}>
                {worktree.texto}
              </span>
              <button type="button" className="botao-da-faixa primario" disabled={abrindo} onClick={() => void responderWorktree(true)}>
                worktree
              </button>
              <button type="button" className="botao-da-faixa" disabled={abrindo} onClick={() => void responderWorktree(false)}>
                mesma pasta
              </button>
            </div>
          ) : (
            <p>{aviso ?? ""}</p>
          )}
        </div>

        <div className="botoes fim">
          <button type="button" className="secundario" onClick={p.cancelar}>
            Cancelar
          </button>
          <button type="button" className="primario" disabled={!podeAbrir || !!worktree} onClick={() => void abrir()}>
            Abrir
          </button>
        </div>
      </div>
    </div>
  );
}
