// Máquinas, na cara nova: onde cada sessão da pessoa roda. Só lê. Em cima, este computador, que não
// depende de conta nem de rede; embaixo, o que as outras máquinas dela contaram ao Tenancy. Daqui não
// sai nada para o Tenancy: nem nome, nem lista. O levantamento e o que falta: docs/maquinas.md.
import { useEffect, useReducer, useState, useSyncExternalStore } from "react";
import { linhaDaMaquina, vistoAs, type LeituraDasMaquinas } from "@novasce/agora";
import type { Conta } from "@novasce/tenancy";
import { esperaVoce, nomeDaPasta, type Bancada } from "../bancada/bancada";
import { cerebroDaPasta } from "../bancada/cerebros";
import { NOME_DO_PROGRAMA } from "../bancada/guardas";
import { oQuePara } from "../bancada/param";
import { Ponto } from "../bancada/Ponto";
import { TRABALHA } from "../agora/frase";
import { Frequencia } from "../cara/Frequencia";
import { EstadoDaTela } from "../casca/estado";
import { useBancada } from "../casca/usar";
import { useConta } from "../conta/usar";
import "../feitos/feitos.css";
import "./maquinas.css";
import { estadoDasOutras, oQueParaNaFrase, OS_CASOS, QUER, situacao } from "./frases";

/** O ritmo do Agora: ao abrir, ao voltar à janela ou à rede, e a cada 5 min com a página aberta. */
const LER_DE_NOVO_MS = 5 * 60_000;
const FOLGA_DO_FOCO_MS = 60_000;

/** O cérebro de cada pasta aberta. Sem dono, ou sem dar para saber, a linha mostra a pasta. */
function useCerebros(bancada: Bancada, pastas: string[]): ReadonlyMap<string, string> {
  const [nomes, setNomes] = useState<ReadonlyMap<string, string>>(new Map());
  const chave = [...new Set(pastas)].sort().join("\n");
  useEffect(() => {
    let vale = true;
    const ler = async () => {
      const lidos = await Promise.all(chave.split("\n").filter(Boolean).map(async (p) => [p, await cerebroDaPasta(bancada.mao, p)] as const));
      if (vale) setNomes(new Map(lidos.flatMap(([p, c]) => (c ? [[p, c.nome] as const] : []))));
    };
    void ler();
    return () => {
      vale = false;
    };
  }, [bancada, chave]);
  return nomes;
}

export function PaginaDasMaquinas(p: { bancada: Bancada; conta: Conta; leitura: LeituraDasMaquinas; irParaSessao: (id: string) => void; entrar: () => void; semRelogio?: boolean }) {
  useBancada(p.bancada);
  const conta = useConta(p.conta);
  const lido = useSyncExternalStore(p.leitura.ouvir, p.leitura.ver);
  const [, passou] = useReducer((n: number) => n + 1, 0);
  const { eu } = conta;

  // As horas andam também sem conta; ler o Tenancy, só com ela e com a página aberta.
  useEffect(() => {
    if (p.semRelogio) return;
    const t = setInterval(passou, 30_000);
    return () => clearInterval(t);
  }, [p.semRelogio]);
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
    const t = p.semRelogio ? undefined : setInterval(ler, LER_DE_NOVO_MS);
    return () => {
      window.removeEventListener("focus", foco);
      window.removeEventListener("online", ler);
      clearInterval(t);
    };
  }, [eu, p.leitura, p.semRelogio]);

  const agora = p.bancada.agora();
  const abertas = p.bancada.abertas();
  const param = oQuePara(p.bancada);
  const trabalham = abertas.filter((s) => s.terminal && TRABALHA.has(s.estado)).length;
  const esperam = abertas.filter(esperaVoce).length;
  const cerebros = useCerebros(p.bancada, abertas.map((s) => s.pasta));
  const home = p.bancada.mao.arquivos.home();
  const segunda = oQueParaNaFrase(param);
  const numeros: [id: string, n: number, rotulo: string][] = [
    ["abertas", abertas.length, abertas.length === 1 ? "aberta aqui" : "abertas aqui"],
    ["trabalham", trabalham, trabalham === 1 ? "trabalha agora" : "trabalham agora"],
    ["esperam", esperam, esperam === 1 ? "espera você" : "esperam você"],
    ["param", param.daIA.length + param.outras.length, param.daIA.length + param.outras.length === 1 ? "para se você sair" : "param se você sair"],
  ];
  const outras = estadoDasOutras(conta, lido.maquinas, agora);
  const lendo = !!eu && (lido.maquinas.estado === "carregando" || lido.esperam.estado === "carregando");

  return (
    <div className="cara cn-pg cn-mq" data-pagina="maquinas" data-rolagem="maquinas">
      <div className="cn-miolo">
        <header className="cn-pg-topo" data-regiao="maquinas-topo">
          <h1>
            <span className="uma-linha">
              {abertas.length === 0 ? "Nenhuma sessão aberta " : abertas.length === 1 ? "1 sessão aberta " : `${abertas.length} sessões abertas `}
              <em>aqui</em>.
            </span>
            <span className="uma-linha cn-segunda" title={segunda} data-regiao="o-que-para">
              {segunda}
            </span>
          </h1>
        </header>
        <div className="cn-pg-fio">
          <Frequencia acordados={[trabalham > 0]} altura={18} />
        </div>

        <section aria-label="Este computador" data-regiao="este-computador">
          <h2>Este computador</h2>
          <dl className="cn-mq-numeros">
            {numeros.map(([id, n, rotulo]) => (
              <div key={id} data-numero={id}>
                <dd>{n}</dd>
                <dt className="cn-pg-apoio uma-linha">{rotulo}</dt>
              </div>
            ))}
          </dl>
          <dl className="cn-mq-casos" data-regiao="os-casos">
            {OS_CASOS.map(([caso, oQueHa]) => (
              <div key={caso}>
                <dt>{caso}</dt>
                <dd className="cn-pg-apoio">{oQueHa}</dd>
              </div>
            ))}
          </dl>
          {abertas.length ? (
            <ul className="cn-pg-lista">
              {abertas.map((s) => {
                const onde = cerebros.get(s.pasta) ?? nomeDaPasta(s.pasta, home);
                const ia = NOME_DO_PROGRAMA[s.programa];
                return (
                  <li key={s.id}>
                    <button type="button" className="cn-pg-linha cn-mq-linha" data-aberta={s.id} aria-label={`Ir para ${s.nome}`} onClick={() => p.irParaSessao(s.id)}>
                      <Ponto estado={s.estado} />
                      <span className="cn-pg-textos">
                        <strong className="uma-linha" title={s.nome}>
                          {s.nome}
                        </strong>
                        <span className="cn-pg-fraco uma-linha" title={onde}>
                          {onde}
                        </span>
                      </span>
                      <span className="cn-pg-textos cn-mq-lado">
                        <span className="uma-linha">{situacao(s, agora)}</span>
                        <span className="cn-pg-fraco uma-linha">{ia ?? "O aplicativo não sabe se algo roda nele"}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <p className="cn-pg-pe">Aqui entram só as sessões abertas por este aplicativo. O que foi aberto por fora dele, num terminal à parte, não aparece.</p>
        </section>

        <section aria-label="As suas outras máquinas" data-regiao="outras-maquinas">
          <div className="cn-mq-cabeca">
            <h2>As suas outras máquinas</h2>
            <button type="button" className="secundario" disabled={!eu || lendo} onClick={() => eu && void p.leitura.ler(eu)}>
              Ler de novo
            </button>
          </div>
          <p className="cn-pg-nota uma-linha" role="status" title={outras.nota}>
            {outras.nota}
          </p>
          <div className="cn-mq-outras">
            {outras.cheio ? (
              <EstadoDaTela estado={outras.cheio.estado} titulo={outras.cheio.titulo} texto={outras.cheio.texto} acao={outras.cheio.entrar ? { rotulo: "Entrar", fazer: p.entrar } : undefined} />
            ) : (
              <ul className="cn-pg-lista">
                {lido.maquinas.valor!.map((m) => {
                  const l = linhaDaMaquina(m, lido.esperam, agora);
                  return (
                    <li key={m.id} className="cn-mq-maquina" data-maquina={m.nome}>
                      <div className="cn-pg-linha">
                        <span className="cn-pg-textos">
                          <strong className="uma-linha" title={l.nome}>
                            {l.nome}
                          </strong>
                          <span className="cn-pg-apoio uma-linha" title={l.resumo} data-regiao="resumo-da-maquina">
                            {l.resumo}
                          </span>
                        </span>
                        <span className="cn-mq-noticia uma-linha" data-fresca={l.fresca || undefined}>
                          {l.noticia}
                        </span>
                      </div>
                      {l.sessoes.length ? (
                        <ul className="cn-mq-esperam">
                          {l.sessoes.map((s, i) => (
                            <li key={i}>
                              <span className="uma-linha" title={s.titulo}>
                                {s.titulo}
                              </span>
                              <span className="cn-pg-fraco uma-linha">
                                {QUER[s.quer]}
                                {s.desde === null ? "" : `, desde ${vistoAs(s.desde, agora).replace(/^às /, "").replace(/^em /, "")}`}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
