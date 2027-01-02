// A mão de verdade: fala o protocolo do Rust (crates/maos-comum) pela ponte do
// Tauri. No Linux fora do Flatpak e no Windows quem responde roda dentro do app;
// no Flatpak, o ajudante no sistema. Para a tela é tudo igual.
import type { MaoDaAtualizacao } from "@novasce/atualizar";
import { rascunhosNaMemoria, type MaoDasNotas, type MaoDosRascunhos } from "@novasce/notas";
import { ForaDaRaiz, type Arquivos, type Entrada, type RespostaDaAjuda } from "@novasce/pastas";
import type { Processo } from "@novasce/sessoes";
import type { Http } from "@novasce/tenancy";
import type { ItemDaConta, MaoDeLonge, MaoDoHost, SaidaDoGit, TerminalAberto } from "./tipos";

export type EventoDaMao =
  | { evento: "dados"; id: string; texto: string; bytes: number }
  | { evento: "saiu"; id: string; codigo: number }
  | { evento: "mao-caiu"; motivo: string };

/** O que o Rust diz de onde está. */
export interface Lugar {
  protocolo: number;
  sistema: "linux" | "windows";
  home: string;
  shell: string;
  brain: string;
  espacos: string[];
}

/** O caminho até o Rust. Os testes trocam pelo ajudante de verdade, sem o Tauri. */
export interface PonteDaMao {
  tipo: "ajudante" | "direta";
  ligar(ouvir: (e: EventoDaMao) => void): Promise<Lugar>;
  pedir<T>(pedido: { op: string } & Record<string, unknown>): Promise<T>;
}

/** O que a janela faz sem a mão: navegador, área de transferência e sair. */
export interface JanelaDoApp {
  abrirNoNavegador(url: string): Promise<void>;
  copiar(texto: string): Promise<void>;
  sair(): Promise<void>;
}

/** A rede até a API, que sai do Rust. */
export interface RedeDoApp {
  baseDaApi: string | null;
  baseDoWeb: string | null;
  http: Http;
}

/** Sem o disco do app, nenhum pedido vai ao Tenancy: a marca de gasto não teria onde ficar. */
export const SEM_DISCO: Omit<MaoDeLonge, "cofre"> = {
  ler: async () => null,
  gravar: () => Promise.reject(new Error("sem a pasta de dados")),
  gastar: () => Promise.reject(new Error("sem a pasta de dados")),
};

/** Sem a mão da atualização, a montagem não recebe versão nova. */
export const SEM_CANAL: MaoDaAtualizacao = {
  montagem: async () => ({ modo: null, instalada: "" }),
  conferir: async () => ({ falha: "resposta" }),
  baixar: async () => ({ falha: "resposta" }),
  instalar: async () => Promise.reject(new Error("esta montagem não recebe versões novas")),
};

const SEM_REDE: RedeDoApp = { baseDaApi: null, baseDoWeb: null, http: { pedir: async () => ({ falhaDeRede: "sem o endereço da API" }) } };

interface Fio {
  /** O que chegou antes de alguém ouvir. */
  guardado: { texto: string; bytes: number }[];
  ouvintes: Set<(dados: string) => void | Promise<void>>;
  saidas: Set<(codigo: number) => void>;
  codigo?: number;
  /** As teclas saem uma leva por vez: a próxima espera a resposta da anterior. */
  escrita: Promise<void>;
  porEscrever: string;
}

type ProcessoDoRust = Omit<Processo, "ambiente"> & { marca?: string };

/** O código de saída de uma sessão que caiu junto com o ajudante. */
export const CODIGO_DA_QUEDA = 129;

export async function maoDoHost(ponte: PonteDaMao, janela: JanelaDoApp, aoCair: (motivo: string) => void = () => {}, rede: RedeDoApp = SEM_REDE, atualizacao: MaoDaAtualizacao = SEM_CANAL, rascunhos: MaoDosRascunhos = rascunhosNaMemoria(), longe: Omit<MaoDeLonge, "cofre"> = SEM_DISCO): Promise<MaoDoHost> {
  const fios = new Map<string, Fio>();
  const vivos = new Set<string>();
  const fio = (id: string): Fio => {
    let f = fios.get(id);
    if (!f) fios.set(id, (f = { guardado: [], ouvintes: new Set(), saidas: new Set(), escrita: Promise.resolve(), porEscrever: "" }));
    return f;
  };
  const entregar = async (id: string, f: Fio, texto: string, bytes: number) => {
    await Promise.all([...f.ouvintes].map((o) => Promise.resolve(o(texto)).catch(() => {})));
    // Só depois de desenhado: um programa que despeja texto espera a tela.
    await ponte.pedir({ op: "recebi", id, bytes }).catch(() => {});
  };
  const saiu = (id: string, codigo: number) => {
    const f = fio(id);
    if (f.codigo !== undefined) return;
    f.codigo = codigo;
    vivos.delete(id);
    for (const s of [...f.saidas]) s(codigo);
  };

  const lugar = await ponte.ligar((e) => {
    if (e.evento === "dados") {
      const f = fio(e.id);
      if (f.ouvintes.size) void entregar(e.id, f, e.texto, e.bytes);
      else f.guardado.push({ texto: e.texto, bytes: e.bytes });
    } else if (e.evento === "saiu") saiu(e.id, e.codigo);
    else {
      for (const id of [...vivos]) saiu(id, CODIGO_DA_QUEDA);
      aoCair(e.motivo);
    }
  });

  /** O pedido com raiz: a mão confere e faz de uma vez, e diz quando o caminho leva para fora. */
  const comRaiz = async <T,>(caminho: string, pedido: { op: string } & Record<string, unknown>): Promise<T> => {
    const r = await ponte.pedir<{ ok: T } | "fora">(pedido);
    if (r === "fora") throw new ForaDaRaiz(caminho);
    return r.ok;
  };
  const arquivos: Arquivos = {
    listar: (caminho) => ponte.pedir<Entrada[]>({ op: "listar", caminho }),
    existe: (caminho) => ponte.pedir<boolean>({ op: "existe", caminho }),
    caminhoReal: (caminho) => ponte.pedir<string>({ op: "caminho-real", caminho }),
    lerDentro: (raiz, caminho) => comRaiz(caminho, { op: "ler-dentro", raiz, caminho }),
    trocarDentro: (raiz, caminho, antes, depois) => comRaiz(caminho, { op: "trocar-dentro", raiz, caminho, antes, depois }),
    apagarDentro: (raiz, caminho) => comRaiz(caminho, { op: "apagar-dentro", raiz, caminho }),
    moverDentro: (raiz, origem, destino) => comRaiz(origem, { op: "mover-dentro", raiz, origem, destino }),
  };
  const notas: MaoDasNotas = {
    listar: (raiz, pular) => ponte.pedir({ op: "notas-listar", raiz, pular }),
    buscar: (raiz, pular, termo, limite) => ponte.pedir({ op: "notas-buscar", raiz, pular, termo, limite }),
    ler: (raiz, caminhos) => ponte.pedir({ op: "notas-ler", raiz, caminhos }),
  };
  const cli = (nome: string, args: string[]) => ponte.pedir<RespostaDaAjuda>({ op: "cli", cli: nome, args });

  return {
    tipo: ponte.tipo,
    sistema: lugar.sistema,
    terminal: {
      async abrir(p) {
        const t = await ponte.pedir<TerminalAberto>({ op: "abrir", ...p });
        if (fio(t.id).codigo === undefined) vivos.add(t.id);
        return t;
      },
      async escrever(id, dados) {
        const f = fio(id);
        if (f.codigo !== undefined) throw new Error("terminal fechado");
        const primeira = f.porEscrever === "";
        f.porEscrever += dados;
        if (primeira) {
          f.escrita = f.escrita
            .catch(() => {})
            .then(() => {
              const leva = f.porEscrever;
              f.porEscrever = "";
              return ponte.pedir<void>({ op: "escrever", id, dados: leva });
            });
        }
        await f.escrita;
      },
      async redimensionar(id, colunas, linhas) {
        await ponte.pedir({ op: "redimensionar", id, colunas, linhas });
      },
      aoReceber(id, ouvir) {
        const f = fio(id);
        f.ouvintes.add(ouvir);
        for (const g of f.guardado.splice(0)) void entregar(id, f, g.texto, g.bytes);
        return () => f.ouvintes.delete(ouvir);
      },
      aoSair(id, ouvir) {
        const f = fio(id);
        f.saidas.add(ouvir);
        // Já tinha saído (um comando curto): avisa quem chegou depois.
        if (f.codigo !== undefined) queueMicrotask(() => f.saidas.has(ouvir) && ouvir(f.codigo!));
        return () => f.saidas.delete(ouvir);
      },
    },
    processos: {
      async tabela() {
        const tabela = await ponte.pedir<ProcessoDoRust[]>({ op: "tabela" });
        return tabela.map(({ marca, ...p }) => (marca === undefined ? p : { ...p, ambiente: { TENANCY_SESSAO: marca } }));
      },
      async sinal(alvos, sinal) {
        await ponte.pedir({ op: "sinal", alvos, sinal });
      },
      async sinalAoGrupo(lider, sinal) {
        await ponte.pedir({ op: "sinal-ao-grupo", lider, sinal });
      },
      doApp: () => ponte.pedir({ op: "do-app" }),
    },
    // No Windows não há sinal: quem leva a árvore é o Job Object de cada sessão.
    encerrarPeloSistema:
      lugar.sistema === "windows"
        ? async (ids) => Object.fromEntries((await ponte.pedir<{ id: string; sobraram: number }[]>({ op: "encerrar", ids })).map((e) => [e.id, e.sobraram]))
        : undefined,
    git: (pasta, args) => ponte.pedir<SaidaDoGit>({ op: "git", pasta, args }),
    // O login do OS, que a aba Agentes troca por um código, é outra coisa: a chave da conta do app está em `conta`.
    cofre: {
      temLogin: async () => false,
      trocar: async () => ({ falha: "sem-login" }),
    },
    conta: {
      ...rede,
      cofre: {
        ler: () => ponte.pedir<string | null>({ op: "cofre-ler" }),
        gravar: (valor) => ponte.pedir<void>({ op: "cofre-gravar", valor }),
        apagar: () => ponte.pedir<void>({ op: "cofre-apagar" }),
      },
    },
    longe: {
      ...longe,
      cofre: {
        ler: () => ponte.pedir<string | null>({ op: "cofre-da-maquina-ler" }),
        gravar: (valor) => ponte.pedir<void>({ op: "cofre-da-maquina-gravar", valor }),
        apagar: () => ponte.pedir<void>({ op: "cofre-da-maquina-apagar" }),
      },
    },
    arquivos: {
      home: () => lugar.home,
      brain: () => lugar.brain,
      repos: () => ponte.pedir<string[]>({ op: "repos", pasta: lugar.brain }),
      recentes: async () => [],
      arquivos: () => arquivos,
      notas: () => notas,
      espacos: () => [...lugar.espacos],
    },
    cli: {
      shell: () => lugar.shell,
      versao: (nome) => cli(nome, ["--version"]),
      ajuda: (nome) => cli(nome, ["--help"]),
    },
    prepararConta: (pasta) => ponte.pedir<ItemDaConta[]>({ op: "preparar-conta", pasta }),
    registros: {
      listar: (contas, desde) => ponte.pedir({ op: "registros-listar", contas, desde }),
      ler: (contas, arquivos) => ponte.pedir({ op: "registros-ler", contas, arquivos }),
      uso: (contas) => ponte.pedir({ op: "uso-das-contas", contas }),
    },
    atualizacao,
    rascunhos,
    abrirPasta: (raiz, caminho) => comRaiz(caminho, { op: "abrir-pasta", raiz, caminho }),
    baseDoWeb: () => null,
    ...janela,
  };
}
