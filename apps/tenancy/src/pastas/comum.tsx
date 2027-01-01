// O que Para continuar e Envios têm em comum: a leitura do disco, a trava de
// clique duplo, a hora do lugar e a folha de colar a resposta.
import { agoraNoFuso, ARQUIVO_DA_RESPOSTA, corpoDaResposta, desfazerResposta, gravarResposta, nomeDe, type Arquivos } from "@novasce/pastas";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Bancada } from "../bancada/bancada";

export const LER_AS_PASTAS_A_CADA_MS = 60_000;

export type Leitura<T> =
  | { fase: "carregando" }
  | { fase: "erro"; motivo: string }
  /** `falhou`: a última releitura não deu certo, e a lista é a de antes. */
  | { fase: "pronta"; valor: T; falhou: string | null };

export const motivoDe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Lê ao abrir, ao voltar para a janela, de minuto em minuto e quando pedem. A resposta atrasada não vale. Sem `ler`, nada se lê. */
export function useLeitura<T>(ler: (() => Promise<T>) | null, semRelogio?: boolean): [Leitura<T>, () => void] {
  const [leitura, setLeitura] = useState<Leitura<T>>({ fase: "carregando" });
  const vez = useRef(0);
  const reler = useCallback(() => {
    if (!ler) return;
    const minha = ++vez.current;
    void ler().then(
      (valor) => vez.current === minha && setLeitura({ fase: "pronta", valor, falhou: null }),
      (e: unknown) =>
        vez.current === minha && setLeitura((antes) => (antes.fase === "pronta" ? { ...antes, falhou: motivoDe(e) } : { fase: "erro", motivo: motivoDe(e) })),
    );
  }, [ler]);
  useEffect(() => {
    reler();
    window.addEventListener("focus", reler);
    const relogio = semRelogio ? null : setInterval(() => document.visibilityState === "visible" && reler(), LER_AS_PASTAS_A_CADA_MS);
    return () => {
      vez.current++;
      window.removeEventListener("focus", reler);
      if (relogio) clearInterval(relogio);
    };
  }, [reler, semRelogio]);
  return [leitura, reler];
}

/** Uma ação por vez neste cartão; a falha vira recado. */
export function useUmaPorVez(bancada: Bancada): [boolean, (f: () => Promise<unknown>) => Promise<void>] {
  const [ocupado, setOcupado] = useState(false);
  const preso = useRef(false);
  const fazer = async (f: () => Promise<unknown>) => {
    if (preso.current) return;
    preso.current = true;
    setOcupado(true);
    try {
      await f();
    } catch (e) {
      bancada.recado(`Não deu certo: ${motivoDe(e)}.`, true);
    } finally {
      preso.current = false;
      setOcupado(false);
    }
  };
  return [ocupado, fazer];
}

/** AAAA-MM-DDTHH:MM no fuso deste computador. */
export const agoraAqui = (bancada: Bancada): string => agoraNoFuso(bancada.agora(), Intl.DateTimeFormat().resolvedOptions().timeZone);

export const diaCurto = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

export const contar = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;

/** Uma linha só, na altura de sempre: vazia, ela continua no lugar. */
export function LinhaReservada(p: { regiao: string; alerta?: boolean; children?: React.ReactNode }) {
  return (
    <p className={p.alerta ? "linha-reservada alerta-texto" : "linha-reservada"} data-regiao={p.regiao} aria-live="polite" title={typeof p.children === "string" ? p.children : undefined}>
      {p.children}
    </p>
  );
}

export interface PastaDaResposta {
  brain: string;
  pasta: string;
  /** O resposta.txt como estava ao abrir a folha; null quando não havia. */
  lido: string | null;
}

/** A resposta como está agora no disco, para a folha abrir com ela. */
export const lerAResposta = async (arquivos: Arquivos, brain: string, pasta: string): Promise<PastaDaResposta> => ({
  brain,
  pasta,
  lido: await arquivos.lerDentro(brain, `${pasta}/${ARQUIVO_DA_RESPOSTA}`),
});

/** A folha por cima da página: o texto vai para o resposta.txt da pasta. */
export function FolhaDaResposta(p: { bancada: Bancada; alvo: PastaDaResposta; destino: string; fechar: () => void; mudou: () => void }) {
  const { brain, pasta, lido } = p.alvo;
  const arquivos = p.bancada.mao.arquivos.arquivos();
  const deAntes = lido === null ? "" : corpoDaResposta(lido);
  const [texto, setTexto] = useState(deAntes);
  const [erro, setErro] = useState("");
  const [ocupado, umaPorVez] = useUmaPorVez(p.bancada);
  const campo = useRef<HTMLTextAreaElement>(null);
  const folha = useRef<HTMLElement>(null);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    campo.current?.focus({ preventScroll: true });
    return () => antes?.focus?.({ preventScroll: true });
  }, []);
  const gravar = () =>
    umaPorVez(async () => {
      setErro("");
      try {
        const g = await gravarResposta(arquivos, brain, pasta, lido, texto, agoraAqui(p.bancada));
        if (!g) return setErro("O resposta.txt mudou enquanto a folha estava aberta. Copie o seu texto, feche e abra de novo.");
        p.bancada.recado(g.depois === null ? "A resposta saiu da pasta." : "Resposta gravada na pasta.", false, async () => {
          const voltou = await desfazerResposta(arquivos, brain, pasta, g);
          p.mudou();
          return voltou ? "A resposta voltou ao que era." : "A resposta mudou depois, ou a pasta saiu do lugar: ficou como está.";
        });
        p.fechar();
        p.mudou();
      } catch (e) {
        setErro(`Não gravei: ${motivoDe(e)}. O seu texto continua aqui.`);
      }
    });
  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && texto === deAntes) return p.fechar();
    if (e.key !== "Tab") return;
    // O foco dá a volta dentro da folha.
    const alvos = Array.from(folha.current?.querySelectorAll<HTMLElement>("textarea, button:not(:disabled)") ?? []);
    const ponta = e.shiftKey ? alvos[0] : alvos.at(-1);
    if (document.activeElement !== ponta) return;
    e.preventDefault();
    (e.shiftKey ? alvos.at(-1) : alvos[0])?.focus();
  };
  return (
    <div className="sobre-a-pagina" data-regiao="folha-da-resposta" onKeyDown={teclas}>
      <section ref={folha} className="folha folha-da-resposta" role="dialog" aria-modal="true" aria-label="Colar a resposta">
        <h1>Colar a resposta</h1>
        <p className="explica uma-linha" title={nomeDe(pasta)}>
          {nomeDe(pasta)}
        </p>
        <textarea ref={campo} className="campo" aria-label="A resposta que chegou" placeholder="Cole aqui o que a pessoa respondeu" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <p className="explica">{p.destino}</p>
        <p className="recado-reservado alerta-texto" role="alert">
          {erro}
        </p>
        <div className="botoes fim">
          <button type="button" className="secundario" onClick={p.fechar}>
            Cancelar
          </button>
          <button type="button" className="primario" disabled={ocupado || texto === deAntes} onClick={() => void gravar()}>
            Gravar
          </button>
        </div>
      </section>
    </div>
  );
}
