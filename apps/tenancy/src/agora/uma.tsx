// Uma por vez: um item de cada vez, pelo teclado ou pelos botões. O que se resolve
// em outra tela pausa a passada até a pessoa voltar.
import { useEffect, useReducer } from "react";
import { fraseDoFim, UmaPorVez, type Forma, type ItemDoAgora } from "@novasce/agora";

export interface Passada {
  uma: UmaPorVez;
  comecou: number;
  acabou: number | null;
}

const MARCA: Record<Forma, [sinal: string, nome: string]> = {
  vez: ["●", "a vez"],
  falta: ["○", "falta"],
  "falta-trava": ["◇", "falta, e não volta atrás"],
  feito: ["✓", "feito"],
  depois: ["→", "para depois"],
  descartado: ["×", "descartado de hoje"],
};

function deOnde(i: ItemDoAgora): string {
  if (i.local) return "De uma sessão deste computador. O botão abre a sessão.";
  if (i.tipo === "review") return "Da Review do Tenancy: as entregas que você aceita. O botão abre a Review no navegador.";
  if (i.id.startsWith("voltou-")) return "Da Review do Tenancy: uma entrega sua que voltou. O botão abre o cartão no navegador.";
  if (i.tipo === "folga") return "Dos pedidos do time que você decide. O botão abre o pedido no navegador; com um toque, só na lista do Agora.";
  if (i.tipo === "enquete") return "Das enquetes do time que chamaram você. O botão abre a enquete no navegador.";
  return "Do Tenancy web, pelo Hoje. O botão abre a tela que resolve, no navegador.";
}

export function TelaUmaPorVez(p: {
  passada: Passada;
  itens: ItemDoAgora[];
  agora: () => number;
  nomeDaLinha: (slug: string | null) => string;
  pode: (i: ItemDoAgora) => string | null;
  /** Abre onde se resolve; falso quando não abriu. */
  levar: (i: ItemDoAgora) => Promise<boolean>;
  sair: () => void;
}) {
  const { uma } = p.passada;
  const [, redesenhar] = useReducer((n: number) => n + 1, 0);
  const mexer = (f: () => void) => {
    f();
    if (uma.terminou && p.passada.acabou === null) p.passada.acabou = p.agora();
    else if (!uma.terminou) p.passada.acabou = null;
    redesenhar();
  };
  const ids = p.itens.map((i) => `${i.id}|${i.titulo}|${i.apoio}|${i.esperaConexao}`).join("\n");
  useEffect(() => mexer(() => uma.sincronizar(p.itens)), [ids, uma]);

  const i = uma.itemDaVez;
  const impede = i ? p.pode(i) : null;
  const fazer = async () => {
    if (!i || impede) return;
    if (await p.levar(i)) mexer(() => uma.atual === i.id && uma.fazer(true));
  };
  const seguir = () => mexer(() => (uma.emPausa ? uma.continuar() : uma.segundaVolta()));
  const naVez = i !== null && !uma.emPausa;

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target instanceof HTMLElement ? e.target : null;
      if (e.defaultPrevented || e.altKey || e.metaKey || alvo?.closest("input, textarea, select")) return;
      const fez = () => e.preventDefault();
      if (e.ctrlKey) {
        if (e.key.toLowerCase() === "z" && !e.shiftKey && uma.podeDesfazer) return fez(), mexer(() => uma.desfazer());
        return;
      }
      if (e.key === "Escape") return fez(), p.sair();
      // O Enter num botão já é o clique dele; segurar a tecla não decide a fila inteira.
      if (e.repeat || (e.key === "Enter" && alvo?.closest("button"))) return;
      if (e.key === "Enter") {
        fez();
        if (naVez) void fazer();
        else if (uma.emPausa || uma.faltamOsDeDepois) seguir();
        else p.sair();
      } else if (naVez && e.key === "ArrowRight") fez(), mexer(() => uma.adiar());
      else if (naVez && e.key === "Backspace") fez(), mexer(() => uma.descartar());
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  return (
    <div className="agora-fundo" data-pagina="agora" data-modo="uma-por-vez">
      <section className="uma" data-regiao="uma" aria-label="Uma por vez">
        <header className="uma-barra" data-regiao="uma-barra">
          <ol className="uma-passos" aria-label="Os itens desta passada">
            {uma.passos.map((x) => (
              <li key={x.id} data-forma={x.forma} title={MARCA[x.forma][1]} aria-label={`${MARCA[x.forma][1]}${x.novo ? ", novo" : ""}`}>
                {MARCA[x.forma][0]}
              </li>
            ))}
          </ol>
          <span className="explica">{uma.volta > 1 ? "De novo, os de depois" : ""}</span>
          <button type="button" className="secundario" data-regiao="uma-sair" onClick={p.sair}>
            Sair
          </button>
        </header>
        {naVez ? (
          <div className="uma-corpo" aria-live="polite">
            <p className="explica uma-linha">{[p.nomeDaLinha(i.linha), uma.contagem].filter(Boolean).join(", ")}</p>
            <h1 className="uma-titulo">{i.titulo}</h1>
            <p className="uma-apoio">{i.apoio}</p>
            <div className="uma-miolo">
              <span className="rotulo-de-campo">DE ONDE VEIO</span>
              <p>{deOnde(i)}</p>
            </div>
            <p className={impede ? "uma-trava alerta-texto" : "uma-trava explica"}>{impede ?? i.alcance ?? ""}</p>
          </div>
        ) : (
          <div className="uma-corpo uma-fim" aria-live="polite">
            {uma.emPausa ? (
              <>
                <h1 className="uma-titulo">Aberto para você resolver</h1>
                <p className="uma-apoio">A passada espera aqui. Ao voltar, siga para a próxima.</p>
              </>
            ) : uma.faltamOsDeDepois ? (
              <>
                <h1 className="uma-titulo">{uma.faltamOsDeDepois === 1 ? "Falta 1 que você deixou para depois" : `Faltam ${uma.faltamOsDeDepois} que você deixou para depois`}</h1>
                <p className="uma-apoio">Eles também seguem no Agora, na mesma ordem.</p>
              </>
            ) : (
              <>
                <h1 className="uma-titulo">Fim da passada</h1>
                <p className="uma-apoio">
                  {fraseDoFim({ feitos: uma.feitos, descartados: uma.descartados, ms: (p.passada.acabou ?? p.agora()) - p.passada.comecou })}
                  {uma.deFora ? ` Ainda há ${uma.deFora} no Agora.` : ""}
                </p>
              </>
            )}
          </div>
        )}
        <footer className="uma-botoes" data-regiao="uma-botoes">
          {naVez ? (
            <>
              <button type="button" className="secundario" onClick={() => mexer(() => uma.descartar())} disabled={uma.travado} title="Backspace">
                Descartar de hoje
              </button>
              <button type="button" className="secundario" onClick={() => mexer(() => uma.adiar())} title="Seta para a direita">
                Deixar para depois
              </button>
              <button type="button" className="primario" onClick={() => void fazer()} disabled={impede !== null} title="Enter">
                {i.verbo}
              </button>
            </>
          ) : (
            <>
              <span />
              {uma.emPausa || uma.faltamOsDeDepois ? (
                <button type="button" className="secundario" onClick={p.sair}>
                  Voltar ao Agora
                </button>
              ) : (
                <span />
              )}
              <button type="button" className="primario" onClick={uma.emPausa || uma.faltamOsDeDepois ? seguir : p.sair}>
                {uma.emPausa ? "Continuar" : uma.faltamOsDeDepois ? (uma.faltamOsDeDepois === 1 ? "Ver agora" : `Ver os ${uma.faltamOsDeDepois} agora`) : "Voltar ao Agora"}
              </button>
            </>
          )}
        </footer>
        <p className="uma-nota explica" data-regiao="uma-nota">
          {uma.podeDesfazer ? (
            <button type="button" className="ligacao" onClick={() => mexer(() => uma.desfazer())}>
              Descartado de hoje. Desfazer (Ctrl+Z)
            </button>
          ) : (
            "Descartar e adiar valem só para esta passada. Esc sai, e o que faltar fica no Agora."
          )}
        </p>
      </section>
    </div>
  );
}
