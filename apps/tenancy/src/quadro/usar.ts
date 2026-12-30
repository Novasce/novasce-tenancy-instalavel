// O que as telas do Quadro dividem: quando ler de novo e como ir ao Tenancy web.
import { useEffect, useReducer, useRef } from "react";
import type { EstadoDaConta } from "@novasce/tenancy";
import type { Bancada } from "../bancada/bancada";

const LER_DE_NOVO_MS = 5 * 60_000;
/** Voltar à janela lê de novo, mas não a cada troca de janela. */
const FOLGA_DO_FOCO_MS = 60_000;

/** Lê ao abrir, quando `chave` muda, ao voltar à janela ou à rede e de tempos em tempos. `chave` nula: não lê. */
export function useLerDeNovo(chave: string | null, ler: () => void, semRelogio?: boolean) {
  const atual = useRef(ler);
  atual.current = ler;
  const [, passou] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (chave === null) return;
    let ultima = 0;
    const agora = () => {
      ultima = Date.now();
      atual.current();
    };
    const foco = () => {
      if (Date.now() - ultima > FOLGA_DO_FOCO_MS) agora();
    };
    agora();
    window.addEventListener("focus", foco);
    window.addEventListener("online", agora);
    const relogios = semRelogio ? [] : [setInterval(agora, LER_DE_NOVO_MS), setInterval(passou, 30_000)];
    return () => {
      window.removeEventListener("focus", foco);
      window.removeEventListener("online", agora);
      relogios.forEach(clearInterval);
    };
  }, [chave, semRelogio]);
}

export interface Web {
  /** O que impede de ir ao Tenancy web agora, ou null. */
  impede: string | null;
  ir: (rota: string) => void;
  /** Um endereço de fora, como a prova. */
  abrir: (url: string) => void;
}

export function webDoQuadro(bancada: Bancada, conta: EstadoDaConta): Web {
  const { mao } = bancada;
  const base = mao.conta.baseDoWeb;
  const abrir = (url: string) => void mao.abrirNoNavegador(url).catch(() => bancada.recado("O navegador não abriu. Tente de novo.", true));
  return {
    impede: base === null ? "Falta o endereço do Tenancy web neste computador. Peça a quem administra." : conta.semRede ? "Sem conexão: o Tenancy web abre quando ela voltar." : null,
    ir: (rota) => base !== null && abrir(base + rota),
    abrir,
  };
}
