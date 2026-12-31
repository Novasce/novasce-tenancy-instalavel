// A frequência: fios de pontos pequenos, um por linha. Quem trabalha acorda o fio; sem
// ninguém trabalhando, tudo descansa e nada se redesenha. É a única coisa que se mexe na
// tela, e não responde a tecla nem a ponteiro.
import { useEffect, useRef } from "react";

const PASSO = 5.6;
/** Quanto do caminho entre dormir e acordar o fio anda por segundo. */
const RITMO = 3;

interface Fio {
  /** 0 dorme, 1 acordado. */
  forca: number;
  fase: number;
}

/** A altura do fio num ponto, em px: calma de ponta a ponta, sem canto. */
export function altura(ponto: number, pontos: number, tempo: number, fio: number, forca: number, amplitude: number): number {
  const borda = Math.sin((Math.PI * (ponto + 0.5)) / pontos) ** 0.6;
  return (Math.sin(ponto * 0.34 - tempo * 1.9 + fio * 1.3) * 0.7 + Math.sin(ponto * 0.13 + tempo * 0.8 + fio) * 0.3) * borda * forca * amplitude;
}

export function Frequencia(p: { acordados: boolean[]; altura: number }) {
  const tela = useRef<HTMLCanvasElement>(null);
  const alvo = useRef(p.acordados);
  alvo.current = p.acordados;
  const fios = useRef<Fio[]>([]);
  const pintar = useRef<() => void>(() => {});
  const estados = p.acordados.join();

  useEffect(() => {
    const c = tela.current;
    // Sem canvas (os testes no jsdom), os estados seguem escritos ao lado de cada fio.
    const x = typeof CanvasRenderingContext2D === "undefined" ? null : c?.getContext("2d");
    if (!c || !x) return;
    const molde = getComputedStyle(c);
    const [verde, repouso] = ["--cn-verde", "--cn-repouso"].map((n) => molde.getPropertyValue(n).trim());
    const calmo = matchMedia("(prefers-reduced-motion: reduce)");
    let quadro = 0;
    let antes = 0;
    let tempo = 0;
    const desenhar = (ms: number) => {
      quadro = 0;
      const dt = antes ? Math.min(0.05, (ms - antes) / 1000) : 0;
      antes = ms;
      const [l, a, d] = [c.clientWidth, c.clientHeight, Math.min(devicePixelRatio || 1, 2)];
      const acordados = alvo.current;
      let vivo = false;
      fios.current = acordados.map((sim, i) => {
        const f = fios.current[i] ?? { forca: 0, fase: i };
        const falta = Number(sim) - f.forca;
        const forca = calmo.matches || Math.abs(falta) < 0.01 ? Number(sim) : f.forca + falta * Math.min(1, dt * RITMO);
        vivo ||= !calmo.matches && (sim || forca > 0);
        return { ...f, forca };
      });
      if (vivo) tempo += dt;
      if (l && a) {
        if (c.width !== Math.round(l * d) || c.height !== Math.round(a * d)) [c.width, c.height] = [Math.round(l * d), Math.round(a * d)];
        x.setTransform(d, 0, 0, d, 0, 0);
        x.clearRect(0, 0, l, a);
        const pontos = Math.floor(l / PASSO);
        const linha = a / fios.current.length;
        fios.current.forEach((f, i) => {
          const meio = (i + 0.5) * linha;
          for (const [cor, opaco, tamanho] of [
            [repouso, 0.45 * (1 - f.forca), 1.25],
            [verde, 0.95 * f.forca, 2.2],
          ] as const) {
            if (opaco < 0.01) continue;
            x.fillStyle = cor;
            x.globalAlpha = opaco;
            for (let n = 0; n < pontos; n++) x.fillRect(n * PASSO + 2 - tamanho / 2, meio + altura(n, pontos, tempo, f.fase, f.forca, linha * 0.28) - tamanho / 2, tamanho, tamanho);
          }
        });
        x.globalAlpha = 1;
      }
      if (vivo) quadro = requestAnimationFrame(desenhar);
      else antes = 0;
    };
    const pedir = () => {
      if (!quadro) quadro = requestAnimationFrame(desenhar);
    };
    pintar.current = pedir;
    const medida = new ResizeObserver(pedir);
    medida.observe(c);
    calmo.addEventListener("change", pedir);
    pedir();
    return () => {
      cancelAnimationFrame(quadro);
      medida.disconnect();
      calmo.removeEventListener("change", pedir);
      pintar.current = () => {};
    };
  }, []);

  useEffect(() => pintar.current(), [estados]);

  return <canvas ref={tela} className="cn-frequencia" style={{ height: p.altura }} data-acordada={p.acordados.some(Boolean) || undefined} aria-hidden="true" />;
}
