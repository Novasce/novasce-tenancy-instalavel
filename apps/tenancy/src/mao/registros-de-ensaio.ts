// Os registros das CLIs no ensaio: sessões inventadas em volta de `agora`, como a mão as resumiria.
import type { Arquivo, Fonte, MaoDosRegistros, SessaoLida, Soma, Trecho } from "@novasce/relatorio";

const MIN = 60_000;
const REPOS = "/home/lia/Brain/repos";
const soma = (respostas: number, entrada: number, saida: number, cacheEscrito: number, cacheLido: number): Soma => ({ respostas, entrada, saida, cacheEscrito, cacheLido });

/** Dias antes de hoje, os trechos em minutos do dia, a ferramenta, a pasta e o que ela usou. */
const SESSOES: [dias: number, trechos: [number, number][], fonte: Fonte, pasta: string, uso: { modelos?: Record<string, Soma>; custo?: number }][] = [
  [0, [[492, 560], [590, 655], [780, 838]], "claude", `${REPOS}/oficina`, { custo: 31.4 }],
  [0, [[540, 600], [625, 690]], "claude", `${REPOS}/oficina/pacotes/ui`, { modelos: { "claude-opus-5-6": soma(84, 220_000, 190_000, 900_000, 14_000_000) } }],
  [0, [[600, 648]], "codex", "/home/lia/Brain", {}],
  [0, [[700, 731]], "claude", `${REPOS}/cadernos`, { modelos: { "modelo-de-exemplo": soma(12, 9_000, 4_000, 0, 0) } }],
  [1, [[545, 720], [800, 1010]], "claude", `${REPOS}/atelie-site`, { custo: 58.2 }],
  [1, [[830, 905]], "agy", `${REPOS}/atelie-site`, {}],
  [2, [[510, 700]], "claude", `${REPOS}/oficina`, { modelos: { "claude-sonnet-5-6-20261201": soma(140, 400_000, 310_000, 2_000_000, 30_000_000) } }],
  [2, [[505, 590], [640, 760]], "codex", `${REPOS}/atelie-api`, {}],
  [5, [[560, 1100]], "claude", `${REPOS}/atelie-api`, { custo: 96 }],
  [6, [[1380, 1500]], "claude", `${REPOS}/cadernos`, { custo: 12 }],
  [9, [[540, 1020]], "claude", "/home/lia/Brain", { custo: 71 }],
];

export function registrosDeEnsaio(agora: number): MaoDosRegistros {
  const dia = (antes: number, minuto: number) => {
    const d = new Date(agora);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - antes, 0, minuto).getTime();
  };
  const tudo = SESSOES.map(([dias, trechos, fonte, pasta, uso], i) => {
    // De manhã cedo, o que o ensaio põe à tarde ainda não aconteceu.
    const t = trechos.map(([a, b]): Trecho => [Math.min(dia(dias, a), agora - MIN), Math.min(dia(dias, b), agora)]);
    const id = `ensaio-${i + 1}`;
    const caminho = `/home/lia/.ensaio/${fonte}/${id}.jsonl`;
    const arquivo: Arquivo = { fonte, raiz: `/home/lia/.ensaio/${fonte}`, caminho, tamanho: 2_000_000 + i, mudouEm: t[t.length - 1][1] };
    const sessao: SessaoLida = { id, pasta, trechos: t, modelos: uso.modelos ?? {}, custoGravado: uso.custo ?? null, ultima: null };
    return { arquivo, sessao };
  });
  return {
    listar: async (_, desde) => ({ arquivos: tudo.map((x) => x.arquivo).filter((a) => a.mudouEm >= desde), falhas: [] }),
    ler: async (_, arquivos) => ({
      leituras: tudo.filter((x) => arquivos.some((a) => a.caminho === x.arquivo.caminho)).map((x) => ({ ...x.arquivo, lido: x.arquivo.tamanho, cabeca: "ensaio", sessoes: [x.sessao] })),
      falhas: [],
    }),
    uso: async (contas) => ({
      claude: ["", ...contas].map((pasta) => ({
        pasta,
        login: pasta ? null : "ensaio",
        limites: pasta ? null : { lidoEm: agora - 4 * MIN, login: "ensaio", cincoHoras: { usado: 34, renovaEm: agora + 95 * MIN }, semana: { usado: 82, renovaEm: dia(-3, 300) } },
        ilegivel: false,
      })),
      codex: { lidoEm: agora - 9 * MIN, login: null, cincoHoras: null, semana: { usado: 6, renovaEm: dia(-5, 600) } },
    }),
  };
}
