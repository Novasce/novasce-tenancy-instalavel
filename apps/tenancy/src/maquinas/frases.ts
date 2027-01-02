// As frases da página Máquinas: cada número com a palavra certa, e o que não se sabe, dito.
import type { Fonte, MaquinaDaPessoa, OQueQuer } from "@novasce/agora";
import { vistoAs } from "@novasce/agora";
import type { EstadoDaConta } from "@novasce/tenancy";
import { duracao } from "@novasce/sessoes";
import { ROTULO_DO_ESTADO, type SessaoDaBancada } from "../bancada/bancada";
import { NOME_DO_PROGRAMA } from "../bancada/guardas";
import type { OQuePara } from "../bancada/param";

const conta = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "Se você sair ou desligar, param as 3: 2 da IA e 1 de terminal." */
export function oQueParaNaFrase({ daIA, outras }: OQuePara): string {
  const n = daIA.length + outras.length;
  if (!n) return "Sair ou desligar não para nada aqui.";
  const quais = daIA.length && outras.length ? `: ${daIA.length} da IA e ${outras.length} de terminal` : "";
  return n === 1 ? "Se você sair ou desligar, ela para." : `Se você sair ou desligar, as ${n} param${quais}.`;
}

/** O que acontece em cada caso, na ordem em que a pessoa pensa neles. Medido: docs/maquinas.md. */
export const OS_CASOS: [caso: string, oQueHa: string][] = [
  ["Fechar a janela", "É o mesmo que sair: todas param. Com IA aberta, o aplicativo pergunta antes; só com terminal, sai direto."],
  ["Desligar o computador", "Todas param, e pode não dar tempo de o aplicativo perguntar."],
  ["Suspender", "Nenhuma trabalha enquanto ele dorme. Quando ele acorda, elas seguem de onde estavam."],
];

/** O que a sessão faz e há quanto tempo. Num terminal, o aplicativo não sabe se algo roda. */
export function situacao(s: SessaoDaBancada, agora: number): string {
  const ha = `há ${duracao((agora - s.estadoDesde) / 1000)}`;
  if (!s.terminal) return s.extra ? "Só o terminal do lado segue aberto" : "Não saiu nem à força";
  if (!NOME_DO_PROGRAMA[s.programa]) return `Terminal aberto ${ha}`;
  const rotulo = ROTULO_DO_ESTADO[s.estado];
  return `${rotulo.charAt(0).toUpperCase()}${rotulo.slice(1)} ${ha}`;
}

export const QUER: Record<OQueQuer, string> = {
  licenca: "pede licença",
  pergunta: "fez uma pergunta",
  login: "pede para entrar numa conta",
  erro: "parou com erro",
  caiu: "caiu",
  terminou: "terminou",
  parada: "parada",
};

export interface EstadoDasOutras {
  /** O que ocupa o lugar da lista quando não há lista a mostrar. */
  cheio: { estado: "carregando" | "vazio" | "erro" | "sem-permissao" | "offline"; titulo: string; texto: string; entrar?: true } | null;
  /** A linha de cima da lista: de quando é o que se lê. */
  nota: string;
}

export function estadoDasOutras(c: Pick<EstadoDaConta, "eu" | "fase" | "semRede" | "recado">, f: Fonte<MaquinaDaPessoa[]>, agora: number): EstadoDasOutras {
  const so = (cheio: EstadoDasOutras["cheio"]): EstadoDasOutras => ({ cheio, nota: "" });
  const aqui = "As sessões deste computador, aí em cima, não dependem disso.";
  const semRede = so({ estado: "offline", titulo: "Sem conexão", texto: `Não deu para ler as suas outras máquinas. ${aqui}` });
  const erro = so({ estado: "erro", titulo: "O Tenancy não respondeu", texto: `Não deu para ler as suas outras máquinas. ${aqui}` });
  const lendo = so({ estado: "carregando", titulo: "Lendo as suas máquinas", texto: "O Tenancy está respondendo." });
  if (!c.eu) {
    if (c.fase === "fora" || c.fase === "entrando") return so({ estado: "sem-permissao", titulo: "Entre para ver as outras", texto: `As suas outras máquinas vêm da sua conta do Tenancy. ${aqui}`, entrar: true });
    return c.semRede ? semRede : c.recado ? erro : lendo;
  }
  if (f.valor === null) return f.estado === "rede" ? semRede : f.estado === "erro" ? erro : f.estado === "sem-acesso" ? so({ estado: "sem-permissao", titulo: "A sua conta não mostra máquinas", texto: `O Tenancy não liberou esta lista para você. ${aqui}` }) : lendo;
  const lido = f.lidoEm === null ? "" : vistoAs(f.lidoEm, agora);
  if (f.estado !== "ok") return { cheio: null, nota: `${f.estado === "rede" ? "Sem conexão" : "O Tenancy não respondeu"}. O que está aqui foi lido ${lido}.` };
  if (!f.valor.length) return so({ estado: "vazio", titulo: "Nenhuma máquina sua no Tenancy", texto: "Quando uma máquina é cadastrada no seu nome, ela aparece aqui." });
  return { cheio: null, nota: `${conta(f.valor.length, "máquina sua", "máquinas suas")} no Tenancy, lidas ${lido}. Este computador também pode estar entre elas.`.replace("sua no Tenancy, lidas", "sua no Tenancy, lida") };
}
