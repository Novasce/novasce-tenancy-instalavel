// Fechar o dia neste computador: mostra o plano, faz só o marcado e deixa o resto.
// O dia do Tenancy se fecha no web, por um botão que só abre o navegador.
import { useEffect, useState } from "react";
import { fraseDoFecho, NAO_FAZ, type PlanoDoFecho } from "@novasce/agora";
import type { Bancada } from "../bancada/bancada";
import type { Telas } from "../bancada/telas";
import { arrumar, fraseDoResultado, lerPlano } from "./daqui";

export function FecharODia(p: { bancada: Bancada; telas: Telas; semWeb: string | null; abrirNoWeb: () => void; sair: () => void; cartoes?: React.ReactNode; /** Quando o dia já foi fechado no Tenancy web. */ fechadoAs?: string | null }) {
  const [plano, setPlano] = useState<PlanoDoFecho | null>(null);
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [fazendo, setFazendo] = useState(false);
  const [resultado, setResultado] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    void lerPlano(p.bancada).then((x) => vivo && setPlano(x));
    return () => {
      vivo = false;
    };
  }, [p.bancada]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) p.sair();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  const marcadas = plano?.faz.filter((l) => !fora.has(l.id)) ?? [];
  const fazer = async () => {
    if (fazendo || resultado || !marcadas.length) return;
    setFazendo(true);
    try {
      setResultado(fraseDoResultado(await arrumar(p.bancada, p.telas, marcadas)));
    } catch (e) {
      setResultado(`Não deu certo: ${e instanceof Error ? e.message : String(e)}.`);
    } finally {
      setFazendo(false);
    }
  };
  const trocar = (id: string) => setFora((x) => new Set(x.has(id) ? [...x].filter((y) => y !== id) : [...x, id]));

  return (
    <div className="agora-fundo" data-pagina="agora" data-modo="fechar-o-dia">
      <section className="fecho" data-regiao="fecho" aria-label="Fechar o dia" aria-busy={!plano || fazendo}>
        <header data-regiao="fecho-topo">
          <h1>Fechar o dia</h1>
          <p className="explica">{p.fechadoAs ? `O seu dia fechou ${p.fechadoAs}, no Tenancy web. Aqui, só o que é deste computador.` : "Aqui, só o que é deste computador. O dia do Tenancy se fecha no Tenancy web."}</p>
        </header>
        <div className="fecho-lista" data-regiao="fecho-lista">
          {!plano ? (
            <p className="explica">Lendo este computador…</p>
          ) : !plano.faz.length && !plano.fica.length && !plano.rodando.length ? (
            <p className="explica">Nada para fechar, pedir ou guardar neste computador.</p>
          ) : (
            <>
              {plano.faz.length ? <h2>O que o botão faz</h2> : null}
              {plano.faz.map((l) => (
                <label key={l.id} className="fecho-linha">
                  <input type="checkbox" checked={!fora.has(l.id)} disabled={fazendo || resultado !== null} onChange={() => trocar(l.id)} />
                  <span className="uma-linha">{l.titulo}</span>
                  <span className="explica uma-linha">{l.apoio}</span>
                </label>
              ))}
              {plano.fica.length ? <h2>Fica como está</h2> : null}
              {plano.fica.map((l) => (
                <div key={l.id} className="fecho-linha">
                  <span aria-hidden="true" />
                  <span className="uma-linha">{l.titulo}</span>
                  <span className="explica uma-linha">{l.apoio}</span>
                </div>
              ))}
              {plano.rodando.length ? <h2>{`Segue rodando: ${plano.rodando.length}`}</h2> : null}
              {plano.rodando.map((s) => (
                <div key={s.id} className="fecho-linha">
                  <span aria-hidden="true" />
                  <span className="uma-linha">{s.nome}</span>
                  <span className="explica uma-linha">{s.motor}</span>
                </div>
              ))}
            </>
          )}
          {p.cartoes}
        </div>
        <p className="fecho-frase" data-regiao="fecho-frase" aria-live="polite">
          {resultado ?? (fazendo ? "Arrumando… O pedido entra quando a sessão mostrar a caixa livre." : plano ? fraseDoFecho(marcadas.length, plano.rodando.length) : "")}
        </p>
        <p className="explica" data-regiao="fecho-nao-faz">
          {NAO_FAZ}
        </p>
        <footer className="fecho-botoes" data-regiao="fecho-botoes">
          <button type="button" className="secundario" onClick={p.abrirNoWeb} disabled={p.semWeb !== null} title={p.semWeb ?? "Abre o Meu dia no navegador, onde o fecho é gravado."}>
            Fechar o dia no Tenancy web
          </button>
          <button type="button" className="secundario" onClick={p.sair}>
            {resultado ? "Voltar ao Agora" : "Agora não"}
          </button>
          <button type="button" className="primario" onClick={() => void fazer()} disabled={fazendo || resultado !== null || !marcadas.length}>
            Arrumar este computador
          </button>
        </footer>
      </section>
    </div>
  );
}
