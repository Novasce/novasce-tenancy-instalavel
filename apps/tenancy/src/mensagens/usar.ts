// As Mensagens moram no App: sair da página e voltar não perde a conversa aberta nem o que se escreveu.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Mensagens } from "@novasce/mensagens";
import type { Conta } from "@novasce/tenancy";
import type { Bancada } from "../bancada/bancada";
import { useConta } from "../conta/usar";
import { discoDasMensagens } from "./guarda";

const LER_A_CONVERSA_MS = 10_000;
const LER_A_LISTA_MS = 60_000;

export function useMensagens(conta: Conta, bancada: Bancada): Mensagens {
  const mensagens = useMemo(
    () =>
      new Mensagens((metodo, rota, corpo) => conta.pedir(metodo, rota, corpo), discoDasMensagens(bancada.mao.rascunhos), {
        agora: () => bancada.agora(),
        nomeNovo: () => crypto.randomUUID(),
        esperar: (ms) => new Promise((f) => setTimeout(f, ms)),
      }),
    [conta, bancada],
  );
  const { eu, venceu } = useConta(conta);
  // Sair da conta apaga o que não foi enviado; a sessão que venceu guarda.
  // Antes dos efeitos da página: a primeira leitura dela já precisa saber quem é.
  useLayoutEffect(() => void mensagens.quem(eu, !venceu), [mensagens, eu, venceu]);
  return mensagens;
}

/** A janela está na frente, com o foco nela. Minimizada ou atrás de outra, não. */
export const naFrente = (): boolean => document.visibilityState === "visible" && document.hasFocus();

/** Lê ao abrir a página, ao voltar à janela ou à rede e de tempos em tempos, com a janela à vista. */
export function useLeitura(mensagens: Mensagens, quem: string | null, semRelogio?: boolean) {
  const ultima = useRef(0);
  useEffect(() => {
    if (quem === null) return;
    const tudo = (deNovo?: boolean) => {
      ultima.current = Date.now();
      void mensagens.lerLista(deNovo);
      void mensagens.ler(deNovo);
    };
    // A leitura que estava no caminho pode ter ficado presa na queda.
    const voltou = () => tudo(true);
    const foco = () => {
      if (Date.now() - ultima.current > LER_A_CONVERSA_MS) tudo();
    };
    tudo();
    window.addEventListener("online", voltou);
    window.addEventListener("focus", foco);
    const aVista = (f: () => void) => () => {
      if (document.visibilityState === "visible") f();
    };
    const relogios = semRelogio ? [] : [setInterval(aVista(() => void mensagens.ler()), LER_A_CONVERSA_MS), setInterval(aVista(() => void mensagens.lerLista()), LER_A_LISTA_MS)];
    return () => {
      window.removeEventListener("online", voltou);
      window.removeEventListener("focus", foco);
      relogios.forEach(clearInterval);
    };
  }, [mensagens, quem, semRelogio]);
}
