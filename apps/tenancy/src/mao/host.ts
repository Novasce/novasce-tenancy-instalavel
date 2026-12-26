// A mão de verdade: fala o protocolo do Rust (crates/maos-comum) pela ponte do
// Tauri. No Linux fora do Flatpak e no Windows quem responde roda dentro do app;
// no Flatpak, o ajudante no sistema. Para a tela é tudo igual.
import type { Arquivos, Entrada, RespostaDaAjuda } from "@novasce/pastas";
import type { Processo } from "@novasce/sessoes";
import type { MaoDoHost, SaidaDoGit, TerminalAberto } from "./tipos";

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

export async function maoDoHost(ponte: PonteDaMao, janela: JanelaDoApp, aoCair: (motivo: string) => void = () => {}): Promise<MaoDoHost> {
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

  const arquivos: Arquivos = {
    listar: (caminho) => ponte.pedir<Entrada[]>({ op: "listar", caminho }),
    ler: (caminho) => ponte.pedir<string | null>({ op: "ler", caminho }),
    existe: (caminho) => ponte.pedir<boolean>({ op: "existe", caminho }),
    gravar: (caminho, texto) => ponte.pedir<void>({ op: "gravar", caminho, texto }),
    apagar: (caminho) => ponte.pedir<void>({ op: "apagar", caminho }),
    mover: (origem, destino) => ponte.pedir<void>({ op: "mover", origem, destino }),
    caminhoReal: (caminho) => ponte.pedir<string>({ op: "caminho-real", caminho }),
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
        ? async (ids) => (await ponte.pedir<{ sobraram: number }[]>({ op: "encerrar", ids })).reduce((n, e) => n + e.sobraram, 0)
        : undefined,
    git: (pasta, args) => ponte.pedir<SaidaDoGit>({ op: "git", pasta, args }),
    // A entrada no Tenancy pelo app é do passo da conta; até lá não há login para trocar.
    cofre: {
      temLogin: async () => false,
      trocar: async () => ({ falha: "sem-login" }),
    },
    arquivos: {
      home: () => lugar.home,
      brain: () => lugar.brain,
      repos: () => ponte.pedir<string[]>({ op: "repos", pasta: lugar.brain }),
      recentes: async () => [],
      arquivos: () => arquivos,
      espacos: () => [...lugar.espacos],
    },
    cli: {
      shell: () => lugar.shell,
      versao: (nome) => cli(nome, ["--version"]),
      ajuda: (nome) => cli(nome, ["--help"]),
    },
    baseDoWeb: () => null,
    ...janela,
  };
}
