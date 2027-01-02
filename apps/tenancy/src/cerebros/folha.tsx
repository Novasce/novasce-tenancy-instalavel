// A folha que entra por cima da página: o foco dá a volta nela, Esc fecha, e ao fechar o foco
// volta para onde estava.
import { useEffect, useRef } from "react";

export function Folha(p: { rotulo: string; titulo: string; fechar: () => void; larga?: boolean; children: React.ReactNode }) {
  const folha = useRef<HTMLElement>(null);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    folha.current?.focus({ preventScroll: true });
    return () => antes?.focus?.({ preventScroll: true });
  }, []);
  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") return p.fechar();
    if (e.key !== "Tab") return;
    const alvos = Array.from(folha.current?.querySelectorAll<HTMLElement>("input:not(:disabled), textarea, select, button:not(:disabled), [tabindex='0']") ?? []);
    const aqui = document.activeElement;
    if (aqui !== (e.shiftKey ? alvos[0] : alvos.at(-1)) && !(e.shiftKey && aqui === folha.current)) return;
    e.preventDefault();
    (e.shiftKey ? alvos.at(-1) : alvos[0])?.focus();
  };
  return (
    <div className="sobre-a-pagina" data-regiao="folha-da-habilidade" onKeyDown={teclas}>
      <section ref={folha} tabIndex={-1} className={p.larga ? "folha cn-hb-folha cn-ag-folha" : "folha cn-hb-folha"} role="dialog" aria-modal="true" aria-label={p.rotulo}>
        <h1 className="uma-linha" title={p.titulo}>
          {p.titulo}
        </h1>
        {p.children}
      </section>
    </div>
  );
}
