// O git de mentira do que a IA fez: os commits de um repositório de ensaio, o identificador
// do que está no disco de ensaio e o texto de cada arquivo em cada commit.
import type { Arquivos } from "@novasce/pastas";
import type { SaidaDoGit } from "./tipos";

export interface FeitoDeEnsaio {
  em: number;
  titulo: string;
  /** O endereço de quem assinou; vazio é o commit da pessoa. */
  assinatura: string;
  arquivos: Record<string, { antes: string | null; depois: string | null }>;
  /** O nome novo de um arquivo que só mudou de nome: leva o texto de `depois`. */
  nomes?: [string, string, string][];
  /** Só na branch de sessão que ficou sem pasta. */
  solto?: boolean;
}

export const ASSINA = { claude: "Claude <noreply@anthropic.com>", codex: "Codex <noreply@openai.com>", agy: "gemini-cli <gemini-cli@exemplo.invalid>" };

const ok = (saida: string): SaidaDoGit => ({ codigo: 0, saida, erro: "" });
const falha = (erro: string): SaidaDoGit => ({ codigo: 128, saida: "", erro });
const NADA = "0".repeat(40);

/** Um identificador que muda com o texto, no tamanho dos do git. */
export function identificador(texto: string): string {
  let h = 0xcbf29ce484222325n;
  for (const c of texto) h = ((h ^ BigInt(c.codePointAt(0)!)) * 0x100000001b3n) & 0xffffffffffffffffn;
  return h.toString(16).padStart(16, "0").padEnd(40, "a");
}
const idDoFeito = (n: number) => String(n + 1).padStart(40, "c");

/** Responde aos pedidos de O que a IA fez; `null` quando o pedido é de outra parte. */
export async function gitDosFeitos(feitos: FeitoDeEnsaio[], arquivos: Arquivos, raiz: string, args: string[]): Promise<SaidaDoGit | null> {
  if (args.includes("log") && args.includes("--raw")) {
    const de = Date.parse(args.find((a) => a.startsWith("--since="))!.slice(8));
    const soltos = args.includes("--branches=sessao-*");
    const linhas = feitos.flatMap((f, n) => {
      if (f.em < de || !!f.solto !== soltos) return [];
      const id = (t: string | null) => (t === null ? NADA : identificador(t));
      const modo = (t: string | null) => (t === null ? "000000" : "100644");
      const raw = [
        ...Object.entries(f.arquivos).map(([c, a]) => `:${modo(a.antes)} ${modo(a.depois)} ${id(a.antes)} ${id(a.depois)} ${a.antes === null ? "A" : a.depois === null ? "D" : "M"}\t${c}`),
        ...(f.nomes ?? []).map(([de, para, t]) => `:100644 100644 ${id(t)} ${id(t)} R100\t${de}\t${para}`),
      ];
      return [{ em: f.em, bloco: `\u001e${idDoFeito(n)}\u001f${idDoFeito(n).replace(/^c/, "d")}\u001f${f.em / 1000}\u001f${f.titulo}\u001f${f.assinatura}\u001f\n\n${raw.join("\n")}\n` }];
    });
    return ok(linhas.sort((a, b) => b.em - a.em).map((l) => l.bloco).join(""));
  }
  if (args[0] === "hash-object") {
    const textos = await Promise.all(args.slice(2).map((c) => arquivos.lerDentro(raiz, `${raiz}/${c}`)));
    return textos.includes(null) ? falha("fatal: could not open") : ok(textos.map((t) => `${identificador(t!)}\n`).join(""));
  }
  if (args[0] === "cat-file" && args[1] === "--filters") {
    const corte = args[2].indexOf(":");
    const [commit, caminho] = [args[2].slice(0, corte), args[2].slice(corte + 1)];
    const f = feitos.find((_, n) => idDoFeito(n) === commit.replace(/^d/, "c"));
    const nome = f?.nomes?.find(([de, para]) => (commit.startsWith("d") ? de : para) === caminho);
    const texto = nome ? nome[2] : f?.arquivos[caminho]?.[commit.startsWith("d") ? "antes" : "depois"];
    return texto == null ? falha(`fatal: path '${caminho}' does not exist`) : ok(texto);
  }
  return null;
}

/** Um dia cheio para as fotos e o autoteste: o que volta, o que ficou e o que está solto. */
export function feitosDeEnsaio(agora: number, raiz: string): { feitos: FeitoDeEnsaio[]; arquivos: Record<string, string> } {
  const h = (n: number) => Math.floor(agora / 1000) * 1000 - n * 3_600_000;
  const capa = (cor: string) => `# Capa\n\nCor: ${cor}\n`;
  return {
    feitos: [
      { em: h(0.5), titulo: "Troca a cor da capa do caderno", assinatura: ASSINA.claude, arquivos: { "Capa.md": { antes: capa("areia"), depois: capa("verde") }, "Miolo.md": { antes: "40 folhas\n", depois: "48 folhas\n" } } },
      { em: h(1.2), titulo: "Escreve a lista de materiais", assinatura: ASSINA.codex, arquivos: { "Materiais.md": { antes: null, depois: "- linho\n- cola\n" } } },
      { em: h(2), titulo: "Ajusta a tabela de preços", assinatura: ASSINA.claude, arquivos: { "Preços.md": { antes: "Caderno: 40\n", depois: "Caderno: 45\n" } } },
      { em: h(2.5), titulo: "Acerto à mão", assinatura: "", arquivos: { "Meu.md": { antes: "a\n", depois: "b\n" } } },
      { em: h(26), titulo: "Junta as medidas da vitrine", assinatura: ASSINA.agy, arquivos: { "Vitrine.md": { antes: "2 m\n", depois: "2,4 m\n" } } },
      { em: h(30), titulo: "Prepara a página de contato", assinatura: ASSINA.claude, arquivos: { "Contato.md": { antes: null, depois: "Contato\n" } }, solto: true },
    ],
    arquivos: { [`${raiz}/Capa.md`]: capa("verde"), [`${raiz}/Miolo.md`]: "52 folhas\n", [`${raiz}/Materiais.md`]: "- linho\n- cola\n", [`${raiz}/Preços.md`]: "Caderno: 48\n", [`${raiz}/Meu.md`]: "b\n", [`${raiz}/Vitrine.md`]: "2 m\n" },
  };
}
