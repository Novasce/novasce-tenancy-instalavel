import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1432, strictPort: true, fs: { allow: ["../.."] } },
  // Estes estilos da cara nova chegam aos testes como texto: o molde, onde o contraste se
  // mede, e os que não podem alcançar a cara de hoje.
  test: { environment: "jsdom", css: { include: [/cara\/(molde|sessao|ajustes|escolha)\.css/] } },
});
