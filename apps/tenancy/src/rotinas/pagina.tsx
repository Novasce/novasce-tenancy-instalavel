// As Rotinas, na cara nova: a frase vira rascunho, a pessoa testa, acerta e liga. Nenhuma
// nasce ligada. Ligada, ela roda com o aplicativo aberto, numa sessão que a pessoa vê.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { desligar, diasPorExtenso, duplicar, horaCurta, lerFrase, ligar, mudar, NOMES_DOS_DIAS, proximaVez, quandoRoda, type Rotina } from "@novasce/rotinas";
import { nomeDaPasta, type Bancada } from "../bancada/bancada";
import type { Entrega } from "../bancada/entrega";
import type { Motor } from "@novasce/pastas";
import { NOME_DA_IA } from "../bancada/modelo";
import { TRABALHA } from "../agora/frase";
import { Frequencia } from "../cara/Frequencia";
import { EstadoDaTela } from "../casca/estado";
import { useBancada } from "../casca/usar";
import "../feitos/feitos.css";
import { oQueFalta, type Rotinas } from "./estado";

export const EXEMPLOS = ["Todo dia útil às 9h, diz quem ficou sem resposta", "Toda sexta às 16h, junta o que eu escrevi na semana", "Toda segunda às 8h, confere o que vence"];
const MOTORES: Motor[] = ["claude", "codex", "agy"];

type Entregar = (sessao: string, texto: string, demorou?: () => void) => Promise<Entrega>;

export function PaginaDasRotinas(p: { rotinas: Rotinas; bancada: Bancada; entregar: Entregar; irParaSessao: (id: string) => void }) {
  useBancada(p.bancada);
  const lista = useSyncExternalStore(p.rotinas.ouvir, p.rotinas.ver);
  const [frase, setFrase] = useState("");
  const [editando, setEditando] = useState<string | null>(null);
  const agora = p.rotinas.agora();
  const ligadas = lista.filter((r) => r.ligada);
  const proxima = ligadas.flatMap((r) => (proximaVez(r, agora) ? [{ r, vez: proximaVez(r, agora)! }] : [])).sort((a, b) => a.vez.localeCompare(b.vez))[0];
  const segunda = proxima ? `A próxima é ${proxima.r.nome}, ${quandoRoda(proxima.vez, agora)}.` : lista.length ? "Nenhuma está ligada." : "Escreva a primeira, com o dia e a hora.";
  const trabalha = lista.some((r) => {
    const s = p.rotinas.sessaoDe(r.id);
    return s !== null && TRABALHA.has(p.bancada.sessao(s)!.estado);
  });
  const trocar = (id: string, f: (r: Rotina) => Rotina) => p.rotinas.mudar((l) => l.map((r) => (r.id === id ? f(r) : r)));
  const novoId = () => `r${p.bancada.agora()}-${Math.random().toString(36).slice(2, 7)}`;

  const criar = () => {
    if (!frase.trim()) return;
    const r: Rotina = { id: novoId(), ...lerFrase(frase), ia: "claude", pasta: p.bancada.mao.arquivos.brain(), ligada: false, desde: null, atendida: null, ultima: null };
    p.rotinas.mudar((l) => [r, ...l]);
    setFrase("");
  };
  const rodar = (r: Rotina) => {
    const aberta = p.rotinas.sessaoDe(r.id);
    if (aberta) return p.irParaSessao(aberta);
    void p.rotinas.rodar(r.id, p.entregar, p.irParaSessao);
  };
  const esquecer = (r: Rotina) => {
    const onde = lista.indexOf(r);
    p.rotinas.mudar((l) => l.filter((x) => x.id !== r.id));
    setEditando(null);
    p.bancada.recado(`${r.nome} foi esquecida.`, false, async () => {
      // Volta desligada: o que roda sozinho só se liga no interruptor.
      p.rotinas.mudar((l) => (l.some((x) => x.id === r.id) ? l : [...l.slice(0, onde), desligar(r), ...l.slice(onde)]));
      return r.ligada ? `${r.nome} voltou, desligada.` : `${r.nome} voltou.`;
    });
  };
  const aberta = lista.find((r) => r.id === editando);

  return (
    <div className="cara cn-pg" data-pagina="rotinas" data-rolagem="rotinas">
      <div className="cn-miolo">
        <header className="cn-pg-topo" data-regiao="rotinas-topo">
          <h1>
            <span className="uma-linha">
              O que roda <em>sozinho</em>.
            </span>
            <span className="uma-linha cn-segunda" title={segunda}>
              {segunda}
            </span>
          </h1>
        </header>
        <form
          className="cn-rt-nova"
          data-regiao="rotinas-nova"
          onSubmit={(e) => {
            e.preventDefault();
            criar();
          }}
        >
          <input className="campo" aria-label="A rotina numa frase" placeholder="Escreva o que ela faz, o dia e a hora" value={frase} onChange={(e) => setFrase(e.target.value)} />
          <button type="submit" className="primario" disabled={!frase.trim()}>
            Fazer o rascunho
          </button>
        </form>
        <div className="cn-rt-exemplos" role="group" aria-label="Exemplos" data-regiao="rotinas-exemplos">
          {EXEMPLOS.map((x) => (
            <button key={x} type="button" className="chip" onClick={() => setFrase(x)}>
              {x}
            </button>
          ))}
        </div>
        <div className="cn-pg-fio">
          <Frequencia acordados={[trabalha]} altura={18} />
        </div>
        <div className="cn-pg-corpo" data-regiao="rotinas-corpo">
          {lista.length ? (
            <ul className="cn-pg-lista">
              {lista.map((r) => {
                const falta = oQueFalta(r);
                const vez = proximaVez(r, agora);
                const naSessao = p.rotinas.sessaoDe(r.id);
                return (
                  <li key={r.id} className="cn-pg-linha cn-rt-linha" data-rotina={r.nome} data-ligada={r.ligada || undefined}>
                    <span className="cn-pg-textos cn-rt-quando">
                      <strong>{r.hora ? horaCurta(r.hora) : "Sem hora"}</strong>
                      <span className="cn-pg-fraco uma-linha" title={diasPorExtenso(r.dias)}>
                        {diasPorExtenso(r.dias)}
                      </span>
                    </span>
                    <span className="cn-pg-textos">
                      <strong className="uma-linha" title={r.nome}>
                        {r.nome}
                      </strong>
                      <span className="cn-pg-apoio uma-linha" title={r.pedido}>
                        {r.pedido}
                      </span>
                      <span className="cn-pg-fraco uma-linha" data-regiao="estado-da-rotina" title={r.ultima ?? undefined}>
                        {falta || (vez ? `Roda ${quandoRoda(vez, agora)}.` : "Desligada.")} {r.ultima ?? "Ainda não rodou."}
                      </span>
                    </span>
                    <span className="cn-rt-botoes">
                      <button type="button" className="secundario" aria-label={`${naSessao ? "Ver a sessão" : r.ultima ? "Rodar agora" : "Testar agora"}: ${r.nome}`} disabled={!r.pedido.trim() || (p.rotinas.estaRodando(r.id) && !naSessao)} title="Abre uma sessão e entrega o pedido nela." onClick={() => rodar(r)}>
                        {naSessao ? "Ver a sessão" : r.ultima ? "Rodar agora" : "Testar agora"}
                      </button>
                      <button type="button" className="secundario" aria-label={`Editar: ${r.nome}`} onClick={() => setEditando(r.id)}>
                        Editar
                      </button>
                      <button type="button" role="switch" className="interruptor" aria-checked={r.ligada} aria-label={`Ligar: ${r.nome}`} disabled={!r.ligada && falta !== ""} title={falta || undefined} onClick={() => trocar(r.id, (x) => (x.ligada ? desligar(x) : ligar(x, agora)))}>
                        <span className="interruptor-trilho" aria-hidden="true" />
                        <span>{r.ligada ? "Ligada" : "Ligar"}</span>
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EstadoDaTela estado="vazio" titulo="Nenhuma rotina ainda" texto="Escreva uma frase ali em cima. Ela vira um rascunho, você testa, e só roda sozinha se você ligar." />
          )}
        </div>
        <p className="cn-pg-pe">
          Rotina ligada roda com o Tenancy aberto, numa sessão que você vê. Ela só pergunta antes de agir se a sua ferramenta já pergunta. Com o aplicativo fechado na hora marcada, ou o computador dormindo, ela espera a próxima vez. Ficam só neste computador, e param se você desligar a cara nova ou o modo avançado.
        </p>
      </div>
      {aberta ? (
        <FolhaDaRotina
          key={aberta.id}
          rotina={aberta}
          bancada={p.bancada}
          fechar={() => setEditando(null)}
          guardar={(m) => {
            trocar(aberta.id, (r) => mudar(r, m, p.rotinas.agora()));
            setEditando(null);
          }}
          duplicar={() => {
            p.rotinas.mudar((l) => l.flatMap((r) => (r.id === aberta.id ? [r, duplicar(r, novoId())] : [r])));
            setEditando(null);
          }}
          esquecer={() => esquecer(aberta)}
        />
      ) : null}
    </div>
  );
}

type Mudanca = Pick<Rotina, "nome" | "pedido" | "dias" | "hora" | "ia" | "pasta">;

function FolhaDaRotina(p: { rotina: Rotina; bancada: Bancada; fechar: () => void; guardar: (m: Mudanca) => void; duplicar: () => void; esquecer: () => void }) {
  const { nome, pedido, dias, hora, ia, pasta } = p.rotina;
  const [r, setR] = useState<Mudanca>({ nome, pedido, dias, hora, ia, pasta });
  const [pastas, setPastas] = useState<string[]>([pasta]);
  const folha = useRef<HTMLElement>(null);
  const home = p.bancada.mao.arquivos.home();
  const mexeu = JSON.stringify(r) !== JSON.stringify({ nome, pedido, dias, hora, ia, pasta });
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    folha.current?.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
    let vivo = true;
    const { arquivos } = p.bancada.mao;
    void Promise.all([arquivos.repos(), p.bancada.recentes()]).then(([a, b]) => vivo && setPastas([...new Set([pasta, arquivos.brain(), ...b, ...a])]), () => {});
    return () => {
      vivo = false;
      antes?.focus?.({ preventScroll: true });
    };
  }, []);
  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && !mexeu) return p.fechar();
    if (e.key !== "Tab") return;
    // O foco dá a volta dentro da folha.
    const alvos = Array.from(folha.current?.querySelectorAll<HTMLElement>("input, textarea, select, button:not(:disabled)") ?? []);
    if (document.activeElement !== (e.shiftKey ? alvos[0] : alvos.at(-1))) return;
    e.preventDefault();
    (e.shiftKey ? alvos.at(-1) : alvos[0])?.focus();
  };
  const por = <K extends keyof Mudanca>(k: K, v: Mudanca[K]) => setR((x) => ({ ...x, [k]: v }));
  const falta = oQueFalta({ ...p.rotina, ...r });
  return (
    <div className="sobre-a-pagina" data-regiao="folha-da-rotina" onKeyDown={teclas}>
      <section ref={folha} className="folha cn-rt-folha" role="dialog" aria-modal="true" aria-label="Editar a rotina">
        <h1>Editar a rotina</h1>
        <label>
          O nome
          <input className="campo" aria-label="O nome" value={r.nome} onChange={(e) => por("nome", e.target.value)} />
        </label>
        <label>
          O pedido, como você pediria à IA
          <textarea className="campo" aria-label="O pedido" value={r.pedido} onChange={(e) => por("pedido", e.target.value)} />
        </label>
        <fieldset>
          <legend>Em que dias</legend>
          <div className="cn-rt-dias">
            {NOMES_DOS_DIAS.map((d, i) => {
              const sim = r.dias.includes(i);
              return (
                <button key={d} type="button" className={sim ? "chip ativo" : "chip"} aria-pressed={sim} onClick={() => por("dias", sim ? r.dias.filter((x) => x !== i) : [...r.dias, i].sort())}>
                  {d}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="cn-rt-dois">
          <label>
            A que horas
            <input type="time" className="campo" aria-label="A que horas" value={r.hora ?? ""} onChange={(e) => por("hora", /^\d{2}:\d{2}$/.test(e.target.value) ? e.target.value : null)} />
          </label>
          <label>
            A pasta em que a sessão abre
            <select className="campo" aria-label="A pasta" value={r.pasta} onChange={(e) => por("pasta", e.target.value)}>
              {pastas.map((x) => (
                <option key={x} value={x}>
                  {nomeDaPasta(x, home)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset>
          <legend>Qual IA</legend>
          <div className="segmentado" role="radiogroup" aria-label="Qual IA">
            {MOTORES.map((x) => (
              <button key={x} type="button" role="radio" aria-checked={r.ia === x} className={r.ia === x ? "chip ativo" : "chip"} onClick={() => por("ia", x)}>
                {NOME_DA_IA[x]}
              </button>
            ))}
          </div>
        </fieldset>
        <p className="cn-pg-fraco cn-rt-falta" role="status">
          {falta && p.rotina.ligada ? `${falta} Guardar assim desliga a rotina.` : falta}
        </p>
        <div className="cn-rt-pe">
          <button type="button" className="secundario" onClick={p.esquecer}>
            Esquecer
          </button>
          <button type="button" className="secundario" onClick={p.duplicar}>
            Duplicar
          </button>
          <span />
          <button type="button" className="secundario" onClick={p.fechar}>
            Cancelar
          </button>
          <button type="button" className="primario" disabled={!mexeu} onClick={() => p.guardar({ ...r, nome: r.nome.trim() || "Rotina" })}>
            Guardar
          </button>
        </div>
      </section>
    </div>
  );
}
