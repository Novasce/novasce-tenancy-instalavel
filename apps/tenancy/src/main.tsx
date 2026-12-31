import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { rodarAutoteste } from "./autoteste/roteiro";
import { criarTerminalXterm } from "./bancada/terminal";
import { prepararLetras } from "./cara/letras";
import { preferenciasDoNavegador } from "./casca/preferencias";
import { rotinasDoNavegador } from "./rotinas/estado";
import { maoDoApp } from "./mao";
import { EstadoDaTela } from "./casca/estado";
import { Bancada } from "./bancada/bancada";
import { imprimirESair, info, noTauri, ouvirNavegacaoDosAgentes } from "./ponte";
import "./estilo.css";

/** Recarregar a tela fecharia as sessões sem perguntar: a tecla e o menu do navegador não valem aqui. */
function semRecarregar() {
  window.addEventListener("keydown", (e) => {
    // Dentro do terminal o Ctrl+R é da CLI: o xterm já o levou e impediu o do navegador.
    if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r")) e.preventDefault();
  });
  window.addEventListener("contextmenu", (e) => {
    if (!(e.target as Element | null)?.closest?.("input, textarea, .xterm")) e.preventDefault();
  });
}

async function iniciar() {
  const i = await info();
  if (i.autoteste) {
    const tema = i.tema === "escuro" ? "escuro" : "claro";
    document.documentElement.dataset.tema = tema;
    const saida = await rodarAutoteste({ criarTerminal: criarTerminalXterm, tema }).catch((e: unknown) => ({ erro: String(e) }));
    await imprimirESair(JSON.stringify(saida));
    return;
  }
  void ouvirNavegacaoDosAgentes();
  if (noTauri()) semRecarregar();
  const raiz = createRoot(document.getElementById("raiz")!);
  const abrir = async () => {
    try {
      const { mao, banco, aviso } = await maoDoApp();
      const bancada = new Bancada(mao, undefined, banco);
      if (aviso) bancada.recado(aviso, true);
      const preferencias = preferenciasDoNavegador();
      if (preferencias.ler().caraNova) await prepararLetras();
      raiz.render(
        <StrictMode>
          <App mao={mao} bancada={bancada} preferencias={preferencias} guardaDasRotinas={rotinasDoNavegador()} />
        </StrictMode>,
      );
    } catch (e) {
      const texto = e instanceof Error ? e.message : String(e);
      raiz.render(<EstadoDaTela estado="erro" titulo="O Tenancy não abriu" texto={`${texto[0].toUpperCase()}${texto.slice(1)}.`} acao={{ rotulo: "Tentar de novo", fazer: () => void abrir() }} />);
    }
  };
  await abrir();
}

void iniciar();
