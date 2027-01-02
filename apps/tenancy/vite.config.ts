import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1432, strictPort: true, fs: { allow: ["../.."] } },
  // Só o CSS da cara nova chega aos testes como texto: o contraste se mede no molde, as páginas não têm cor solta, e nada dele alcança a cara de hoje.
  test: { environment: "jsdom", css: { include: [/(molde|janela|agora|sessao|pagina|cara|feitos|cerebros|ajustes|escolha)\.css/] } },
});
