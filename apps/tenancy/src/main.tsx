import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { rodarAutoteste } from "./autoteste/roteiro";
import { criarTerminalXterm } from "./bancada/terminal";
import { preferenciasDoNavegador } from "./casca/preferencias";
import { maoDoApp } from "./mao";
import { EstadoDaTela } from "./casca/estado";
import { Bancada } from "./bancada/bancada";
import { imprimirESair, info, ouvirNavegacaoDosAgentes } from "./ponte";
import "./estilo.css";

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
  const raiz = createRoot(document.getElementById("raiz")!);
  const abrir = async () => {
    try {
      const { mao, banco } = await maoDoApp();
      raiz.render(
        <StrictMode>
          <App mao={mao} bancada={new Bancada(mao, undefined, banco)} preferencias={preferenciasDoNavegador()} />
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
