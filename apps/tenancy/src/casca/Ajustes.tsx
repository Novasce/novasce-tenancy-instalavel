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

export function Ajustes(p: { escolhas: Escolhas; mudar: (e: Escolhas) => void; bancada: Bancada; grupos: Grupos; versao?: React.ReactNode; regras?: React.ReactNode }) {
  useBancada(p.bancada);
  const [aviso, setAviso] = useState<string | null>(null);
  const alternar = () => {
    if (!p.escolhas.modoAvancado) {
      setAviso(null);
      p.mudar({ ...p.escolhas, modoAvancado: true });
      return;
    }
    const texto = avisoAoDesligar(p.bancada.abertas().length);
    if (texto) setAviso(texto);
    else p.mudar({ ...p.escolhas, modoAvancado: false });
  };
  return (
    <div className="pagina ajustes" data-pagina="ajustes">
      <h1>Ajustes</h1>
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
        <p className="explica">O desenho novo da janela e do Agora, só neste computador. As outras páginas seguem como estão. Liga e desliga na hora, sem fechar nenhuma sessão. Só tem a versão clara: o seu tema volta quando você desligar.</p>
      </section>
      <section className="grupo">
        <h2>Sessões</h2>
        <button type="button" role="switch" className="interruptor" aria-checked={p.escolhas.modoAvancado} onClick={alternar}>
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
      {p.versao}
      {p.escolhas.caraNova && p.escolhas.modoAvancado ? <SecaoPorCerebro escolhas={p.escolhas} mudar={p.mudar} mao={p.bancada.mao} /> : null}
      {p.escolhas.modoAvancado ? <SecaoDosGrupos grupos={p.grupos} /> : null}
      {p.escolhas.modoAvancado ? <ContasDoClaude escolhas={p.escolhas} mudar={p.mudar} bancada={p.bancada} /> : null}
      {p.escolhas.modoAvancado && temTema(p.bancada.mao.sistema, "claude") ? <SecaoDoTema escolhas={p.escolhas} mudar={p.mudar} bancada={p.bancada} /> : null}
      {p.regras}
    </div>
  );
}
