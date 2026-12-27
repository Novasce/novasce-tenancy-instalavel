// Persona e regras (UC48): as regras "Sempre" moram na configuração da própria
// CLI (`.claude/settings.local.json`, `permissions.allow`), por pasta. Ajustes
// lista e revogar tira na origem.
import { alterarDentro, ForaDaRaiz } from "@novasce/pastas";
import { useEffect, useState } from "react";
import { nomeDaPasta, type Bancada } from "./bancada";
import { useBancada } from "../casca/usar";

export const ARQUIVO_DE_REGRAS = ".claude/settings.local.json";

export interface Regra {
  regra: string;
  pasta: string;
}

/** Lê o JSON das regras; null quando não é um. */
function lerJson(texto: string | null): { permissions?: { allow?: unknown } } | null {
  if (!texto) return null;
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

/** A pasta da casa e a de cada sessão aberta, sem repetir. */
export function pastasDasRegras(bancada: Bancada): string[] {
  return [...new Set([bancada.mao.arquivos.brain(), ...bancada.abertas().map((s) => s.pasta)])];
}

/** As regras de cada pasta, e as pastas cujo arquivo é um atalho para fora: essas não se leem, e a tela diz. */
export async function lerRegras(bancada: Bancada): Promise<{ regras: Regra[]; fora: string[] }> {
  const arquivos = bancada.mao.arquivos.arquivos();
  const regras: Regra[] = [];
  const fora: string[] = [];
  for (const pasta of pastasDasRegras(bancada)) {
    try {
      const allow = lerJson(await arquivos.lerDentro(pasta, `${pasta}/${ARQUIVO_DE_REGRAS}`))?.permissions?.allow;
      if (Array.isArray(allow)) for (const r of allow) if (typeof r === "string") regras.push({ regra: r, pasta });
    } catch (e) {
      if (!(e instanceof ForaDaRaiz)) throw e;
      fora.push(pasta);
    }
  }
  return { regras, fora };
}

/**
 * Tira a regra do arquivo, sem levar junto o que outra revogação ou a própria CLI
 * gravou no meio. Devolve false quando a regra já não está lá.
 */
export async function revogar(bancada: Bancada, r: Regra): Promise<boolean> {
  return alterarDentro(bancada.mao.arquivos.arquivos(), r.pasta, `${r.pasta}/${ARQUIVO_DE_REGRAS}`, (texto) => {
    const json = lerJson(texto);
    const allow = json?.permissions?.allow;
    if (!json || !Array.isArray(allow) || !allow.includes(r.regra)) return null;
    json.permissions!.allow = allow.filter((x) => x !== r.regra);
    return JSON.stringify(json, null, 2) + "\n";
  });
}

export function RegrasSempre({ bancada }: { bancada: Bancada }) {
  useBancada(bancada);
  const [volta, mudou] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [{ regras, fora }, setLidas] = useState<{ regras: Regra[]; fora: string[] }>({ regras: [], fora: [] });
  const pastas = pastasDasRegras(bancada).join("\n");
  useEffect(() => {
    let vivo = true;
    void lerRegras(bancada).then(
      (r) => vivo && setLidas(r),
      () => vivo && setErro("As regras não foram lidas."),
    );
    return () => {
      vivo = false;
    };
  }, [bancada, pastas, volta]);
  const home = bancada.mao.arquivos.home();
  return (
    <section className="grupo regras">
      <h2>O que faz sem perguntar · {regras.length}</h2>
      <p className="explica">As regras moram na configuração da própria CLI: valem dentro e fora do app, e nunca para qualquer comando.</p>
      {regras.length === 0 ? (
        <p className="explica">Nada ainda: o degrau de fazer sem perguntar nasce vazio.</p>
      ) : (
        <ul className="lista-de-regras">
          {regras.map((r) => (
            <li key={`${r.pasta}|${r.regra}`} className="linha-de-regra">
              <code>{r.regra}</code>
              <span className="explica">{nomeDaPasta(r.pasta, home)}</span>
              <span className="mono explica">{ARQUIVO_DE_REGRAS}</span>
              <button
                type="button"
                className="link perigo-texto"
                aria-label={`Revogar ${r.regra}`}
                onClick={async () => {
                  setErro((await revogar(bancada, r).catch(() => false)) ? null : "Não revogou: o arquivo de regras mudou ou não está lá.");
                  mudou((n) => n + 1);
                }}
              >
                Revogar
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="aviso-reservado-curto" aria-live="polite">
        {erro ?? (fora.length ? `Não li as regras de ${fora.map((f) => nomeDaPasta(f, home)).join(", ")}: o arquivo é um atalho para fora da pasta. Confira na própria CLI.` : "")}
      </p>
    </section>
  );
}
