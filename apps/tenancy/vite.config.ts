import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1432, strictPort: true, fs: { allow: ["../.."] } },
  // Só o molde da cara nova chega aos testes como texto: o contraste se mede nele.
  test: { environment: "jsdom", css: { include: [/(molde|feitos)\.css/] } },
});
