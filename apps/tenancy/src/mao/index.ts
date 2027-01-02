// Qual mão o app usa. Na janela do app, a de verdade (dentro do app ou pelo
// ajudante do Flatpak); com `--ensaio`, no navegador e nos testes, a de ensaio.
import type { Conferida, MaoDaAtualizacao, Montagem } from "@novasce/atualizar";
import { bancoDoApp } from "../bancada/banco-do-app";
import { bancoNaMemoria, type BancoDeSessoes, type LinhaDoBanco } from "../bancada/banco";
import { chamar, noTauri, novoCanal } from "../ponte";
import { maoDeEnsaio } from "./ensaio";
import { maoDoHost, type EventoDaMao, type JanelaDoApp, type Lugar, type RedeDoApp } from "./host";
import type { MaoDosRascunhos } from "@novasce/notas";
import type { Resposta } from "@novasce/tenancy";
import type { MaoDeLonge, MaoDoHost } from "./tipos";

export type { MaoDoHost } from "./tipos";

export interface MaoAberta {
  mao: MaoDoHost;
  banco: BancoDeSessoes;
  /** O que a pessoa precisa saber do banco das sessões. */
  aviso?: string | null;
}

const janela: JanelaDoApp = {
  async sair() {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().destroy();
  },
  async abrirNoNavegador(url) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  },
  async copiar(texto) {
    await navigator.clipboard.writeText(texto);
  },
};

/** Abre a mão do app. Falha com a frase que a pessoa lê (o ajudante que não respondeu). */
export async function maoDoApp(): Promise<MaoAberta> {
  if (!noTauri()) return { mao: maoDeEnsaio(), banco: bancoNaMemoria() };
  const aberta = await abrirMao();
  // Fechar pela moldura pergunta antes (UC22) e sair fecha de verdade. Só depois de a mão
  // abrir: na tela de erro ninguém ouviria, e a janela não fecharia.
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  void getCurrentWindow().onCloseRequested((e) => {
    e.preventDefault();
    window.dispatchEvent(new CustomEvent("tenancy:sair"));
  });
  return aberta;
}

async function redeDoApp(): Promise<RedeDoApp> {
  return {
    baseDaApi: await chamar<string | null>("api_base"),
    baseDoWeb: await chamar<string | null>("web_base"),
    // O Rust que recusa o pedido vale como falta de resposta: a tela nunca fica esperando.
    http: { pedir: (pedido) => chamar<Resposta>("api_pedir", { pedido }).catch(() => ({ falhaDeRede: "o pedido não saiu" })) },
  };
}

const atualizacao: MaoDaAtualizacao = {
  montagem: () => chamar<Montagem>("atualizar_montagem"),
  conferir: () => chamar<Conferida>("atualizar_conferir"),
  baixar: async (andou) => chamar("atualizar_baixar", { canal: await novoCanal<number | null>(andou) }),
  instalar: () => chamar<void>("atualizar_instalar"),
};

const rascunhos: MaoDosRascunhos = {
  ler: () => chamar("rascunhos_ler"),
  comecar: (id, linhas) => chamar("rascunho_comecar", { id, linhas }),
  somar: (id, linha) => chamar("rascunho_somar", { id, linha }),
  apagar: (id) => chamar("rascunho_apagar", { id }),
  separar: (id) => chamar("rascunho_separar", { id }),
};

const longe: Omit<MaoDeLonge, "cofre"> = {
  ler: () => chamar<unknown>("longe_ler"),
  gravar: (valor) => chamar<void>("longe_gravar", { valor }),
  gastar: (chave) => chamar<boolean>("longe_gastar", { chave }),
};

async function abrirMao(): Promise<MaoAberta> {
  const tipo = await chamar<"ensaio" | "ajudante" | "direta">("tipo_da_mao");
  if (tipo === "ensaio") return { mao: { ...maoDeEnsaio(), ...janela }, banco: bancoNaMemoria() };
  const mao = await maoDoHost(
    {
      tipo,
      ligar: async (ouvir) => chamar<Lugar>("mao_ligar", { canal: await novoCanal<EventoDaMao>(ouvir) }),
      pedir: (pedido) => chamar("mao_pedir", { pedido }),
    },
    janela,
    (motivo) => window.dispatchEvent(new CustomEvent("tenancy:mao-caiu", { detail: motivo })),
    await redeDoApp(),
    atualizacao,
    rascunhos,
    longe,
  );
  try {
    const { sessoes, aviso } = await chamar<{ sessoes: LinhaDoBanco[]; aviso: string | null }>("banco_ler");
    return { mao, banco: bancoDoApp(sessoes, (linhas) => chamar("banco_gravar", { sessoes: linhas })), aviso };
  } catch (e) {
    // Sem ler, gravar apagaria o que está lá: esta abertura fica só na memória.
    return { mao, banco: bancoNaMemoria(), aviso: `As sessões de antes não abriram, e as de agora não serão lembradas: ${e instanceof Error ? e.message : String(e)}.` };
  }
}
