// A árvore das notas: só as linhas à vista vão para a tela, para milhares de notas rolarem
// como dez. Uma parada de Tab, e as setas andam por dentro.
import { useLayoutEffect, useRef, useState } from "react";
import type { LinhaDaTela, Notas } from "./estado";

/** A cara nova tem letra maior, e a linha cresce com ela. */
const ALTURA = { hoje: 26, nova: 32 };
const FOLGA = 8;

export function Arvore(p: { notas: Notas; aberta: { raiz: string; caminho: string } | null; nova?: boolean }) {
  const { notas } = p;
  const ALTURA_DA_LINHA = p.nova ? ALTURA.nova : ALTURA.hoje;
  const linhas = notas.linhas();
  const caixa = useRef<HTMLDivElement>(null);
  const [vista, setVista] = useState({ topo: 0, altura: 600 });
  const [cursor, setCursor] = useState<string | null>(null);
  const daAberta = p.aberta ? `${p.aberta.raiz}\n${p.aberta.caminho}\n` : null;
  const aqui = Math.max(0, linhas.findIndex((l) => l.chave === (cursor ?? daAberta)));

  useLayoutEffect(() => {
    const c = caixa.current!;
    const medir = () => setVista({ topo: c.scrollTop, altura: c.clientHeight || 600 });
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(medir);
    o.observe(c);
    return () => o.disconnect();
  }, []);

  const trazer = (i: number) => {
    const c = caixa.current!;
    const topo = i * ALTURA_DA_LINHA;
    if (topo < c.scrollTop) c.scrollTop = topo;
    else if (topo + ALTURA_DA_LINHA > c.scrollTop + c.clientHeight) c.scrollTop = topo + ALTURA_DA_LINHA - c.clientHeight;
  };
  // Abriu uma nota: a linha dela aparece e o cursor vai para lá.
  const indiceDaAberta = daAberta ? linhas.findIndex((l) => l.chave === daAberta) : -1;
  useLayoutEffect(() => {
    if (indiceDaAberta < 0) return;
    setCursor(null);
    trazer(indiceDaAberta);
  }, [daAberta, indiceDaAberta < 0]);

  const agir = (l: LinhaDaTela) => {
    setCursor(l.chave);
    if (l.tipo === "nota") void notas.abrir(l.raiz, l.caminho);
    else notas.alternar(l.raiz, l.tipo === "espaco" ? "" : l.caminho);
  };
  const teclas = (e: React.KeyboardEvent) => {
    const l = linhas[aqui];
    if (!l) return;
    const nivel = nivelDe(l);
    const ir = (i: number) => {
      const j = Math.min(linhas.length - 1, Math.max(0, i));
      setCursor(linhas[j].chave);
      trazer(j);
    };
    const pasta = l.tipo === "espaco" ? "" : l.caminho;
    if (e.key === "ArrowDown") ir(aqui + 1);
    else if (e.key === "ArrowUp") ir(aqui - 1);
    else if (e.key === "Home") ir(0);
    else if (e.key === "End") ir(linhas.length - 1);
    else if (e.key === "ArrowRight" && l.tipo !== "nota") l.aberta ? ir(aqui + 1) : notas.alternar(l.raiz, pasta, true);
    else if (e.key === "ArrowLeft") {
      if (l.tipo !== "nota" && l.aberta) notas.alternar(l.raiz, pasta, false);
      else {
        let i = aqui - 1;
        while (i > 0 && nivelDe(linhas[i]) >= nivel) i--;
        ir(i);
      }
    } else if (e.key === "Enter" || e.key === " ") agir(l);
    else return;
    e.preventDefault();
  };

  const de = Math.max(0, Math.floor(vista.topo / ALTURA_DA_LINHA) - FOLGA);
  const ate = Math.min(linhas.length, Math.ceil((vista.topo + vista.altura) / ALTURA_DA_LINHA) + FOLGA);
  return (
    <div
      ref={caixa}
      className="notas-arvore"
      data-regiao="arvore-das-notas"
      role="tree"
      aria-label="Notas"
      tabIndex={0}
      aria-activedescendant={linhas[aqui] && aqui >= de && aqui < ate ? `nota-${aqui}` : undefined}
      onKeyDown={teclas}
      onScroll={(e) => setVista({ topo: e.currentTarget.scrollTop, altura: e.currentTarget.clientHeight || 600 })}
    >
      <div style={{ height: linhas.length * ALTURA_DA_LINHA, position: "relative" }}>
        {linhas.slice(de, ate).map((l, k) => {
          const i = de + k;
          const total = l.tipo === "nota" ? null : l.total;
          return (
            <div
              key={l.chave}
              id={`nota-${i}`}
              role="treeitem"
              aria-level={nivelDe(l) + 1}
              aria-expanded={l.tipo === "nota" ? undefined : l.aberta}
              aria-selected={l.chave === daAberta}
              className={`notas-linha ${l.tipo}${l.chave === daAberta ? " ativa" : ""}${i === aqui ? " cursor" : ""}`}
              style={{ top: i * ALTURA_DA_LINHA, paddingLeft: 8 + nivelDe(l) * 12 }}
              title={l.nome}
              onClick={() => agir(l)}
            >
              <span className="notas-seta" aria-hidden="true">
                {l.tipo === "nota" ? "" : l.aberta ? "▾" : "▸"}
              </span>
              <span className="uma-linha">{l.nome}</span>
              <span className="notas-total">{l.tipo === "espaco" && l.aviso ? l.aviso : total}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const nivelDe = (l: LinhaDaTela): number => (l.tipo === "espaco" ? 0 : l.nivel + 1);
