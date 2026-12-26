// A prova da mão de verdade: a Bancada inteira sobre o ajudante do host, sem o
// Tauri no meio. Só no Linux, depois de `cargo build -p maos-host`. Fica fora do
// `npm test` porque abre processos de verdade.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "node", include: ["prova/**/*.prova.ts"], testTimeout: 30_000 },
});
