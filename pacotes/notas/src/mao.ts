// O que as Notas pedem à mão além dos arquivos: a lista, a busca e a leitura em lote, que num
// pedido por nota custariam milhares de idas e voltas.
import type { ArquivosNaMemoria } from "@novasce/pastas";
import { dobrar } from "./nomes";

export interface NotaNaLista {
  /** Relativo à raiz, no nome exato do disco. */
  caminho: string;
  /** Quando mudou, em milissegundos desde 1970. */
  mexida: number;
}

export interface ListaDeNotas {
  existe: boolean;
  notas: NotaNaLista[];
  pastas: string[];
  /** Pastas que o sistema não deixou abrir. */
  fechadas: number;
  cortou: boolean;
}

export interface NotaAchada {
  caminho: string;
  linha: number;
  trecho: string;
}

export interface MaoDasNotas {
  listar(raiz: string, pular: string[]): Promise<ListaDeNotas>;
  buscar(raiz: string, pular: string[], termo: string, limite: number): Promise<{ achadas: NotaAchada[]; cortou: boolean }>;
  /** Os textos na ordem pedida, até onde coube (nunca zero): quem pede segue de onde parou. */
  ler(raiz: string, caminhos: string[]): Promise<{ textos: (string | null)[] }>;
}

const oculta = (rel: string): boolean => rel.split("/").some((p) => p.startsWith(".") || p === "node_modules");

/** A mão das notas sobre os arquivos da memória, para o ensaio e os testes. */
export function notasNaMemoria(arquivos: ArquivosNaMemoria): MaoDasNotas {
  const listar = (raiz: string, pular: string[]): ListaDeNotas => {
    const todos = Object.keys(arquivos.todos()).filter((c) => c.startsWith(`${raiz}/`)).map((c) => c.slice(raiz.length + 1));
    const repos = todos.filter((c) => /\/\.git(\/|$)/.test(`/${c}`)).map((c) => c.slice(0, Math.max(0, c.indexOf("/.git"))));
    const fora = (c: string) => oculta(c) || [...repos.filter(Boolean), ...pular].some((p) => c === p || c.startsWith(`${p}/`));
    const vistos = todos.filter((c) => !fora(c));
    const pastas = new Set<string>();
    for (const c of vistos) for (let i = c.indexOf("/"); i >= 0; i = c.indexOf("/", i + 1)) pastas.add(c.slice(0, i));
    return { existe: arquivos.existe(raiz), notas: vistos.filter((c) => /.\.md$/i.test(c)).sort().map((caminho) => ({ caminho, mexida: 0 })), pastas: [...pastas].sort(), fechadas: 0, cortou: false };
  };
  return {
    listar: async (raiz, pular) => listar(raiz, pular),
    async buscar(raiz, pular, termo, limite) {
      const alvo = dobrar(termo.trim());
      if (!alvo) return { achadas: [], cortou: false };
      const achadas = listar(raiz, pular).notas.flatMap(({ caminho }) => {
        const linhas = (arquivos.lerDentro(raiz, `${raiz}/${caminho}`) ?? "").split(/\r?\n/);
        const i = linhas.findIndex((l) => dobrar(l).includes(alvo));
        return i < 0 ? [] : [{ caminho, linha: i + 1, trecho: linhas[i].trim().slice(0, 160) }];
      });
      return { achadas: achadas.slice(0, limite), cortou: achadas.length > limite };
    },
    ler: async (raiz, caminhos) => ({ textos: caminhos.map((c) => arquivos.lerDentro(raiz, `${raiz}/${c}`)) }),
  };
}
