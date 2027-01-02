// A borda da lateral que se arrasta, nas duas caras. Enquanto a pessoa puxa, a largura
// muda direto no estilo da janela, sem redesenhar o app; ao soltar, a escolha é
// guardada e os terminais recebem um tamanho só.
import { useEffect, useRef } from "react";
import { LARGURA_MINIMA } from "./largura";
import "./borda.css";

const PASSO = 16;
/** Um clique na borda com a mão tremendo não é arrastar. */
const FOLGA_DO_CLIQUE = 3;

export function BordaDaLateral(p: {
  largura: number | null;
  fabrica: number;
  maxima: number;
  /** Undefined volta à de fábrica. */
  escolher: (largura: number | undefined) => void;
  /** Os terminais esperam para mudar de tamanho enquanto a borda está na mão. */
  segurar: (sim: boolean) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const aqui = p.largura ?? p.fabrica;
  /** O gesto em curso, com o ponteiro ou com a tecla; `largura` é a última que apareceu. */
  const gesto = useRef<{ x: number; de: number; largura: number; mudou: boolean } | null>(null);

  const mostrar = (largura: number | null) => {
    const janela = el.current?.parentElement;
    for (const nome of ["--lateral", "--cn-menu"]) {
      if (largura === null) janela?.style.removeProperty(nome);
      else janela?.style.setProperty(nome, `${largura}px`);
    }
    el.current?.setAttribute("aria-valuenow", String(largura ?? p.fabrica));
  };
  const comecar = (x: number) => (gesto.current ??= { x, de: aqui, largura: aqui, mudou: false });
  const levar = (para: number) => {
    const g = gesto.current!;
    const nova = Math.round(Math.min(p.maxima, Math.max(LARGURA_MINIMA, para)));
    if (!g.mudou) p.segurar(true);
    g.mudou = true;
    if (nova === g.largura) return;
    g.largura = nova;
    mostrar(nova);
  };
  const soltar = () => {
    const g = gesto.current;
    gesto.current = null;
    if (!g?.mudou) return;
    // Parou onde começou: a escolha de antes continua, também a que cedeu à janela.
    if (g.largura === g.de) mostrar(p.largura);
    else p.escolher(g.largura);
    p.segurar(false);
  };
  const voltar = () => {
    gesto.current = null;
    mostrar(null);
    p.escolher(undefined);
    p.segurar(false);
  };
  // A janela perdeu a vez com a tecla apertada: o `keyup` não chega, e os terminais não podem ficar esperando.
  const soltarAgora = useRef(soltar);
  soltarAgora.current = soltar;
  useEffect(() => {
    const perdeu = () => soltarAgora.current();
    window.addEventListener("blur", perdeu);
    return () => {
      window.removeEventListener("blur", perdeu);
      perdeu();
    };
  }, []);

  return (
    <div
      ref={el}
      className="borda-da-lateral"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="Largura da lateral"
      aria-valuemin={LARGURA_MINIMA}
      aria-valuemax={p.maxima}
      aria-valuenow={aqui}
      title="Arraste para mudar a largura. Dois cliques voltam à de fábrica."
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        comecar(e.clientX);
      }}
      onPointerMove={(e) => {
        const g = gesto.current;
        if (!g || !(e.buttons & 1)) return;
        if (g.mudou || Math.abs(e.clientX - g.x) >= FOLGA_DO_CLIQUE) levar(g.de + e.clientX - g.x);
      }}
      onPointerUp={soltar}
      onPointerCancel={soltar}
      onLostPointerCapture={soltar}
      onDoubleClick={voltar}
      onKeyDown={(e) => {
        const agora = gesto.current?.largura ?? aqui;
        const para = { ArrowLeft: agora - PASSO, ArrowRight: agora + PASSO, Home: LARGURA_MINIMA, End: p.maxima }[e.key];
        if (para === undefined && e.key !== "Enter") return;
        e.preventDefault();
        if (para === undefined) return voltar();
        comecar(0);
        levar(para);
      }}
      onKeyUp={soltar}
      onBlur={soltar}
    />
  );
}
