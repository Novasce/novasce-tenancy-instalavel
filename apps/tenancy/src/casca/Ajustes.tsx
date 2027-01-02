// Ajustes: modo avançado (IN04) e tema. Desligar com sessão aberta avisa e só
// esconde a Bancada; nenhuma sessão é encerrada.
import { useRef, useState } from "react";
import type { Bancada } from "../bancada/bancada";
import type { Escolhas, Tema } from "./preferencias";
import { contaNova, falhaDoPreparo, prepararConta } from "../bancada/contas";
import { temTema } from "../bancada/tema-das-ferramentas";
import type { Grupos } from "../bancada/grupos";
import { SecaoDosGrupos } from "./Grupos";
import { SecaoPorCerebro } from "./PorCerebro";
import { SecaoDoTema } from "./TemaDasFerramentas";
import { useBancada } from "./usar";
import { SecaoDeQuemResponde } from "../bancada/quem-responde";

const TEMAS: { id: Tema; rotulo: string }[] = [
  { id: "claro", rotulo: "Claro" },
  { id: "escuro", rotulo: "Escuro" },
  { id: "sistema", rotulo: "Sistema" },
];

export function avisoAoDesligar(abertas: number): string | null {
  if (abertas === 0) return null;
  return abertas === 1
    ? "1 sessão continua aberta. O item Sessões só sai da lateral; ligue o modo avançado de novo para voltar a ela."
    : `${abertas} sessões continuam abertas. O item Sessões só sai da lateral; ligue o modo avançado de novo para voltar a elas.`;
}

/** As contas do Claude além da de sempre: uma pasta por conta (CLAUDE_CONFIG_DIR). */
function ContasDoClaude(p: { escolhas: Escolhas; mudar: (e: Escolhas) => void; bancada: Bancada }) {
  const home = p.bancada.mao.arquivos.home();
  const [nome, setNome] = useState("");
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean } | null>(null);
  const [criando, setCriando] = useState(false);
  const contas = p.escolhas.contasDoClaude;
  // Entre o clique e a pasta pronta, outra escolha pode ter mudado.
  const agora = useRef(p.escolhas);
  agora.current = p.escolhas;
  const criar = async () => {
    if (criando) return;
    const r = contaNova(nome, contas, home);
    if ("recusa" in r) return setAviso({ texto: r.recusa, erro: true });
    setCriando(true);
    try {
      const falha = falhaDoPreparo(await prepararConta(p.bancada.mao, r.conta));
      p.mudar({ ...agora.current, contasDoClaude: [...agora.current.contasDoClaude, r.conta] });
      setNome("");
      setAviso(falha ? { texto: falha, erro: true } : { texto: `Conta ${r.conta.nome} pronta. Abra uma sessão nela e faça o login.`, erro: false });
    } catch (e) {
      setAviso({ texto: `A conta não foi criada: ${e instanceof Error ? e.message : String(e)}.`, erro: true });
    } finally {
      setCriando(false);
    }
  };
  return (
    <section className="grupo" data-regiao="contas-do-claude">
      <h2>Contas do Claude</h2>
      <p className="explica">Cada conta tem a pasta e o login dela, feito na própria CLI, na primeira sessão. Conversas, ajustes, skills e as notas .md são os da conta de sempre, por atalho: o que muda numa, muda em todas. O que a conta já tiver de próprio fica. Os servidores MCP não vão junto, porque podem levar chave: cadastre na conta nova os que usar.</p>
      <ul className="lista-de-regras">
        <li className="linha-de-conta">
          <span>A de sempre</span>
          <span className="mono explica">~/.claude</span>
          <span />
        </li>
        {contas.map((c) => (
          <li key={c.pasta} className="linha-de-conta">
            <span>{c.nome}</span>
            <span className="mono explica">{c.pasta.replace(home, "~")}</span>
            <button
              type="button"
              className="link perigo-texto"
              aria-label={`Tirar a conta ${c.nome}`}
              title="A conta sai da lista; a pasta dela fica no computador."
              onClick={() => p.mudar({ ...p.escolhas, contasDoClaude: contas.filter((x) => x !== c) })}
            >
              Tirar
            </button>
          </li>
        ))}
      </ul>
      <div className="conta-nova">
        <input className="campo" aria-label="nome da conta" placeholder="nome da conta" value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void criar()} />
        <button type="button" className="secundario" disabled={!nome.trim() || criando} onClick={() => void criar()}>
          Criar conta
        </button>
      </div>
      <p className={aviso?.erro ? "resultado-reservado perigo-texto" : "resultado-reservado"} aria-live="polite" data-regiao="aviso-da-conta">
        {aviso?.texto}
      </p>
    </section>
  );
}

export type Aba = "sessoes" | "sua-ia" | "geral" | "ligacoes" | "conta";

/** As cinco abas da cara nova, na ordem do desenho. */
export const ABAS: { id: Aba; rotulo: string }[] = [
  { id: "sessoes", rotulo: "Sessões" },
  { id: "sua-ia", rotulo: "A sua IA" },
  { id: "geral", rotulo: "Geral" },
  { id: "ligacoes", rotulo: "Ligações" },
  { id: "conta", rotulo: "Conta" },
];

/** O lugar do que só existe com o modo avançado: a aba diz onde se liga, em vez de ficar vazia. */
function SemModoAvancado(p: { titulo: string; texto: string; irParaSessoes: () => void }) {
  return (
    <section className="grupo">
      <h2>{p.titulo}</h2>
      <p className="explica">{p.texto}</p>
      <div className="botoes">
        <button type="button" className="secundario" onClick={p.irParaSessoes}>
          Ver o modo avançado
        </button>
      </div>
    </section>
  );
}

export function Ajustes(p: {
  escolhas: Escolhas;
  mudar: (e: Escolhas) => void;
  bancada: Bancada;
  grupos: Grupos;
  versao?: React.ReactNode;
  regras?: React.ReactNode;
  /** A aba aberta, só com a cara nova. Sem ela, a página é uma só. */
  aba?: Aba;
  irParaAba?: (aba: Aba) => void;
  /** Quem entrou, na aba Conta. */
  conta?: React.ReactNode;
  /** Aprovar de longe, na aba A sua IA. */
  longe?: React.ReactNode;
}) {
  useBancada(p.bancada);
  const [aviso, setAviso] = useState<string | null>(null);
  const avancado = p.escolhas.modoAvancado;
  const alternar = () => {
    if (!avancado) {
      setAviso(null);
      p.mudar({ ...p.escolhas, modoAvancado: true });
      return;
    }
    const texto = avisoAoDesligar(p.bancada.abertas().length);
    if (texto) setAviso(texto);
    else p.mudar({ ...p.escolhas, modoAvancado: false });
  };
  // As mesmas seções servem às duas caras: o que muda é só onde cada uma fica.
  const aparencia = (
    <section className="grupo">
      <h2>Aparência</h2>
      <div className="segmentado" role="group" aria-label="Tema">
        {TEMAS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={p.escolhas.tema === t.id ? "chip ativo" : "chip"}
            aria-pressed={p.escolhas.tema === t.id}
            disabled={p.escolhas.caraNova}
            title={p.escolhas.caraNova ? "A cara nova só tem a versão clara." : undefined}
            onClick={() => p.mudar({ ...p.escolhas, tema: t.id })}
          >
            {t.rotulo}
          </button>
        ))}
      </div>
      <button type="button" role="switch" className="interruptor" aria-checked={p.escolhas.caraNova} onClick={() => p.mudar({ ...p.escolhas, caraNova: !p.escolhas.caraNova })}>
        <span className="interruptor-trilho" aria-hidden="true" />
        Cara nova
      </button>
      <p className="explica">
        {p.aba
          ? "O desenho novo, só neste computador. Liga e desliga na hora, sem fechar nenhuma sessão. Só tem a versão clara: o seu tema volta quando você desligar."
          : "O desenho novo da janela e do Agora, só neste computador. As outras páginas seguem como estão. Liga e desliga na hora, sem fechar nenhuma sessão. Só tem a versão clara: o seu tema volta quando você desligar."}
      </p>
    </section>
  );
  const sessoes = (
    <section className="grupo">
      <h2>Sessões</h2>
      <button type="button" role="switch" className="interruptor" aria-checked={avancado} onClick={alternar}>
        <span className="interruptor-trilho" aria-hidden="true" />
        Modo avançado
      </button>
      <p className="explica">Mostra as Sessões, com Claude, ChatGPT e Gemini.</p>
      <div className="aviso-reservado" aria-live="polite">
        {aviso ? (
          <div className="aviso">
            <p>{aviso}</p>
            <div className="botoes">
              <button
                type="button"
                className="primario"
                onClick={() => {
                  setAviso(null);
                  p.mudar({ ...p.escolhas, modoAvancado: false });
                }}
              >
                Esconder as Sessões
              </button>
              <button type="button" className="secundario" onClick={() => setAviso(null)}>
                Manter
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
  const dosGrupos = avancado ? <SecaoDosGrupos grupos={p.grupos} /> : null;
  const contas = avancado ? <ContasDoClaude escolhas={p.escolhas} mudar={p.mudar} bancada={p.bancada} /> : null;
  const tema = avancado && temTema(p.bancada.mao.sistema, "claude") ? <SecaoDoTema escolhas={p.escolhas} mudar={p.mudar} bancada={p.bancada} /> : null;
  if (!p.aba)
    return (
      <div className="pagina ajustes" data-pagina="ajustes">
        <h1>Ajustes</h1>
        {aparencia}
        {sessoes}
        {p.versao}
        {dosGrupos}
        {contas}
        {tema}
        {p.regras}
      </div>
    );
  const ir = (aba: Aba) => p.irParaAba?.(aba);
  const semAvancado = (titulo: string, texto: string) => <SemModoAvancado titulo={titulo} texto={texto} irParaSessoes={() => ir("sessoes")} />;
  const corpo: Record<Aba, React.ReactNode> = {
    sessoes: (
      <>
        {sessoes}
        {dosGrupos}
      </>
    ),
    "sua-ia": avancado ? (
      <>
        <SecaoDeQuemResponde escolhas={p.escolhas} mudar={p.mudar} />
        {p.regras}
        <SecaoPorCerebro escolhas={p.escolhas} mudar={p.mudar} mao={p.bancada.mao} />
        {p.longe}
      </>
    ) : semAvancado("O que faz sem perguntar", "Aparece aqui com o modo avançado ligado."),
    geral: (
      <>
        {aparencia}
        {tema}
      </>
    ),
    ligacoes: contas ?? semAvancado("Contas do Claude", "Aparecem aqui com o modo avançado ligado."),
    conta: (
      <>
        {p.conta}
        {p.versao}
      </>
    ),
  };
  const andar = (e: React.KeyboardEvent, n: number) => {
    const para = { ArrowRight: n + 1, ArrowLeft: n - 1, Home: 0, End: ABAS.length - 1 }[e.key];
    if (para === undefined) return;
    e.preventDefault();
    const aba = ABAS[(para + ABAS.length) % ABAS.length].id;
    ir(aba);
    document.getElementById(`aba-${aba}`)?.focus();
  };
  // As cinco ficam montadas e só uma aparece: trocar de aba não perde um texto pela metade.
  return (
    <div className="pagina ajustes cara" data-pagina="ajustes">
      <h1>Ajustes</h1>
      <div className="aj-abas" role="tablist" aria-label="Partes dos Ajustes" data-regiao="abas-dos-ajustes">
        {ABAS.map((a, n) => (
          <button
            key={a.id}
            id={`aba-${a.id}`}
            type="button"
            role="tab"
            data-regiao={`aba-${a.id}`}
            className={a.id === p.aba ? "chip ativo" : "chip"}
            aria-selected={a.id === p.aba}
            aria-controls={`corpo-${a.id}`}
            tabIndex={a.id === p.aba ? 0 : -1}
            onClick={() => ir(a.id)}
            onKeyDown={(e) => andar(e, n)}
          >
            {a.rotulo}
          </button>
        ))}
      </div>
      {ABAS.map((a) => (
        <div key={a.id} id={`corpo-${a.id}`} role="tabpanel" aria-labelledby={`aba-${a.id}`} className="aj-corpo" data-aba={a.id} hidden={a.id !== p.aba}>
          {corpo[a.id]}
        </div>
      ))}
    </div>
  );
}
