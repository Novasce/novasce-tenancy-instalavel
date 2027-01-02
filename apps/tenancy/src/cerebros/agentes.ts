// Os agentes guardados: a lista, o que se sabe do primeiro cliente, levar a outro cérebro e desfazer.
// Só `levar` grava, e só com o texto limpo: a habilidade nasce pela porta de instalar, e a rotina
// nasce desligada. Do cérebro de origem só se lê.
import { chamaAHabilidade, conferir, desinstalar, habilidadeCom, instalar, nomesDoCerebro, pedidoDaHabilidade, type DoPrimeiro, type Habilidade, type NoDestino, type NomesDoCerebro, type OQueVai } from "@novasce/habilidades";
import { nascida, type Rotina } from "@novasce/rotinas";
import type { Bancada } from "../bancada/bancada";
import { cerebroDaPasta, cerebrosDe, type Cerebro } from "../bancada/cerebros";
import type { Rotinas } from "../rotinas/estado";
import type { CerebroLido } from "./ler";

export interface Agente {
  h: Habilidade;
  /** O cérebro em que ele está: foi lá que nasceu. */
  de: Cerebro;
  /** As rotinas que o chamam; sempre ao menos uma. */
  rotinas: Rotina[];
}

/** As habilidades que alguma rotina do mesmo cérebro chama. A que não se lê, ou não se usa, não aparece. */
export async function lerAgentes(bancada: Bancada, lidos: CerebroLido[], rotinas: Rotina[]): Promise<Agente[]> {
  const donos = await Promise.all(rotinas.map((r) => cerebroDaPasta(bancada.mao, r.pasta)));
  return lidos.flatMap(({ c, habilidades }) =>
    ("falhou" in habilidades ? [] : habilidades.habilidades).flatMap((h): Agente[] => {
      const dela = h.naoUsa === null ? rotinas.filter((r, i) => donos[i]?.raiz === c.raiz && chamaAHabilidade(r.pedido, c.raiz, h)) : [];
      return dela.length ? [{ h, de: c, rotinas: dela }] : [];
    }),
  );
}

/** Os nomes do que há no cérebro de origem, lidos agora. */
export async function lerNomes(bancada: Bancada, a: Agente): Promise<NomesDoCerebro> {
  const mao = bancada.mao.arquivos;
  return nomesDoCerebro(mao.arquivos(), a.de.raiz, a.h.pasta, await mao.notas().listar(a.de.raiz, []));
}

/** O nome do cérebro, os que a pessoa disse, os arquivos dele e os outros cérebros, menos o que recebe. */
export function doPrimeiro(bancada: Bancada, a: Agente, destino: Cerebro, nomes: string[], outros: string): DoPrimeiro {
  const ditos = outros.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
  const vizinhos = cerebrosDe(bancada.mao).filter((c) => !c.pessoal && c.raiz !== a.de.raiz && c.raiz !== destino.raiz);
  return { nomes: [...(a.de.pessoal ? [] : [a.de.nome]), ...ditos], arquivos: [...nomes, ...vizinhos.map((c) => c.nome)] };
}

export interface Levado {
  destino: Cerebro;
  caminho: string;
  texto: string;
  /** As rotinas como nasceram: diferente disto, alguém mexeu. */
  rotinas: Rotina[];
}

/** Faz nascer a habilidade e as rotinas no outro cérebro. Com algo marcado, nada se grava. */
export async function levar(bancada: Bancada, rotinas: Rotinas, destino: Cerebro, vai: OQueVai, de: DoPrimeiro): Promise<Levado | { ha: NoDestino } | { marcado: true }> {
  if (!conferir(vai, de).limpo) return { marcado: true };
  const r = await instalar(bancada.mao.arquivos.arquivos(), destino.raiz, habilidadeCom(vai.pasta, vai.texto, bancada.mao.sistema), bancada.mao.sistema);
  if (!r.instalou) return { ha: r.ha };
  const pedido = pedidoDaHabilidade({ pasta: vai.pasta }, r.caminho, "");
  const novas = vai.horarios.map((h) => nascida({ id: `r${bancada.agora()}-${Math.random().toString(36).slice(2, 7)}`, nome: vai.pasta, pedido, dias: h.dias, hora: h.hora, pasta: destino.raiz }));
  rotinas.mudar((l) => [...novas, ...l]);
  return { destino, caminho: r.caminho, texto: vai.texto, rotinas: novas };
}

/** Tira só o que `levar` criou, e só se ninguém mexeu: uma rotina ligada, mudada ou já usada segura tudo. */
export async function desfazerLevado(bancada: Bancada, rotinas: Rotinas, l: Levado): Promise<"saiu" | "mexeram"> {
  const igual = (r: Rotina) => !rotinas.estaRodando(r.id) && JSON.stringify(rotinas.ver().find((x) => x.id === r.id)) === JSON.stringify(r);
  if (!l.rotinas.every(igual)) return "mexeram";
  if ((await desinstalar(bancada.mao.arquivos.arquivos(), l.destino.raiz, l.caminho, l.texto)) === "mudou") return "mexeram";
  const saem = new Set(l.rotinas.filter(igual).map((r) => r.id));
  rotinas.mudar((lista) => lista.filter((r) => !saem.has(r.id)));
  return "saiu";
}
