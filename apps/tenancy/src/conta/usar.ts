import { useSyncExternalStore } from "react";
import type { Conta, EstadoDaConta } from "@novasce/tenancy";

/** O retrato da conta; redesenha quando ela muda. */
export function useConta(conta: Conta): EstadoDaConta {
  return useSyncExternalStore(conta.ouvir, conta.ver);
}

/** O que a lateral mostra no pé. */
export function rotuloDaConta(e: EstadoDaConta): string {
  if (e.fase === "dentro") return e.eu?.nome ?? "Conta";
  return e.fase === "conferindo" ? "Conferindo a conta…" : "Entrar";
}
