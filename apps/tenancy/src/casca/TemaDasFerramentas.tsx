// O tema da Novasce no Claude e no ChatGPT: desligado de fábrica, dito antes o que
// grava, e com a volta.
import { useEffect, useRef, useState } from "react";
import type { Bancada } from "../bancada/bancada";
import { gravarTema, pastasDoTema, temTema, tirarTema, type PastaDoTema } from "../bancada/tema-das-ferramentas";
import type { Escolhas } from "./preferencias";

const NOME = { claude: "Claude", codex: "ChatGPT" };

/** Uma sessão aberta lê o arquivo do tema enquanto roda: ele só sai depois dela. */
function emUso(bancada: Bancada): boolean {
  return bancada.abertas().some((s) => temTema(bancada.mao.sistema, s.programa));
}

/** Desligado com sessão aberta: os arquivos saem quando a última fecha, também se o app reabriu no meio. */
export function useTemaSaindo(bancada: Bancada, escolhas: Escolhas, mudar: (e: Escolhas) => void): void {
  const saindo = escolhas.temaDasFerramentas === "saindo" && !emUso(bancada);
  const agora = useRef(escolhas);
  agora.current = escolhas;
  useEffect(() => {
    if (!saindo) return;
    let vivo = true;
    void tirarTema(bancada.mao.arquivos.arquivos(), pastasDoTema(bancada.mao.arquivos.home(), escolhas.contasDoClaude)).then((ficaram) => {
      if (!vivo) return;
      if (ficaram.length) bancada.recado(`O tema não saiu de ${ficaram[0].replace(bancada.mao.arquivos.home(), "~")}. Apague o arquivo à mão.`, true);
      mudar({ ...agora.current, temaDasFerramentas: "desligado" });
    });
    return () => {
      vivo = false;
    };
  }, [saindo]);
}

export function SecaoDoTema(p: { bancada: Bancada; escolhas: Escolhas; mudar: (e: Escolhas) => void }) {
  const { arquivos } = p.bancada.mao;
  const [texto, setTexto] = useState("");
  const ligado = p.escolhas.temaDasFerramentas === "ligado";
  const ligar = async () => {
    p.mudar({ ...p.escolhas, temaDasFerramentas: "ligado" });
    const feito = async (x: PastaDoTema) => ({ ...x, deu: await gravarTema(arquivos.arquivos(), x) });
    const todas = await Promise.all(pastasDoTema(arquivos.home(), p.escolhas.contasDoClaude).map(feito));
    const falhou = todas.find((x) => x.deu === "falhou");
    // As duas primeiras são as de sempre.
    const semPasta = todas.slice(0, 2).filter((x) => x.deu === "sem-pasta").map((x) => NOME[x.ferramenta]);
    if (falhou) return setTexto(`Não deu para gravar em ${falhou.pasta.replace(arquivos.home(), "~")}/themes: ali a sessão abre com o tema de antes.`);
    setTexto(semPasta.length ? `Ligado. O ${semPasta.join(" e o ")} ainda não abriu neste computador: ganha o tema depois da primeira vez.` : "Ligado. Vale nas próximas sessões que você abrir.");
  };
  const desligar = () => {
    const espera = emUso(p.bancada);
    p.mudar({ ...p.escolhas, temaDasFerramentas: "saindo" });
    setTexto(espera ? "Desligado. Os arquivos saem quando as sessões do Claude e do ChatGPT fecharem." : "Desligado. Os arquivos do tema saíram.");
  };
  return (
    <section className="grupo" data-regiao="tema-das-ferramentas">
      <h2>Cores das ferramentas</h2>
      <button type="button" role="switch" className="interruptor" aria-checked={ligado} onClick={() => (ligado ? desligar() : void ligar())}>
        <span className="interruptor-trilho" aria-hidden="true" />
        Tema da Novasce no Claude e no ChatGPT
      </button>
      <p className="explica">
        Grava dois arquivos na pasta themes de ~/.claude, de ~/.codex e de cada conta, e vale só nas sessões abertas por aqui. Com ele, o ChatGPT mostra um aviso dele mesmo ao abrir. Desligar tira os arquivos.
      </p>
      <p className="resultado-reservado" aria-live="polite">
        {texto}
      </p>
    </section>
  );
}
