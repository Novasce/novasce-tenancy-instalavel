// O que as duas caras do Agora dividem: as frases de cada estado, o aviso da leitura e o
// que vai na agenda e na semana. Quem desenha escolhe só a forma.
import { casaDe, desatualizado, falhaDoGoogle, fraseDoResto, FUSO_DA_CASA, hojeNaAgenda, hora, onde, proximo, quando, reais, resto, semProximo, toque, veDinheiro, vistoAs, type EstadoDaLista, type Lido } from "@novasce/agora";
import { TODAS, type EstadoDaConta } from "@novasce/tenancy";
import type { EstadoDaTelaId } from "../casca/estado";

export const TITULO: Partial<Record<EstadoDaLista | "fora", string>> = {
  carregando: "Lendo o seu dia",
  fora: "Agora",
  "sem-rede": "Sem conexão",
  erro: "O Tenancy não respondeu",
  "sem-permissao": "Agora",
};

export const VAZIOS: Record<Exclude<EstadoDaLista, "lista" | "carregando"> | "fora", { estado: EstadoDaTelaId; titulo: string; texto: string }> = {
  vazio: { estado: "vazio", titulo: "Tudo em dia", texto: "Quando algo precisar de você, aparece aqui." },
  "sem-rede": { estado: "offline", titulo: "Não dá para saber o que espera você", texto: "O Tenancy não foi alcançado. Confira a internet; a leitura volta sozinha com a conexão." },
  erro: { estado: "erro", titulo: "Não dá para saber o que espera você", texto: "A leitura falhou ou veio fora do formato. Tente de novo daqui a pouco." },
  "sem-permissao": { estado: "sem-permissao", titulo: "O Hoje não está liberado para a sua conta", texto: "Peça a quem administra o acesso ao Hoje no Tenancy web." },
  fora: { estado: "sem-permissao", titulo: "Entre para ver o que espera você", texto: "É a mesma conta do Tenancy web." },
};

export function dataPorExtenso(ms: number): string {
  const d = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO_DA_CASA, weekday: "long", day: "numeric", month: "long" }).format(ms);
  return d[0].toUpperCase() + d.slice(1);
}

/** O que falhou na leitura, ou a hora dela. */
export function avisoDaLeitura(p: { lido: Lido; conta: EstadoDaConta; agora: number; semWeb: boolean }): { texto: string; alerta: boolean } {
  const velho = p.conta.eu ? desatualizado(p.lido) : null;
  const texto = velho
    ? `${velho.motivo === "rede" ? "Sem conexão." : "Parte da leitura falhou."}${velho.desde === null ? "" : ` O que aparece foi visto ${vistoAs(velho.desde, p.agora)}.`}`
    : p.semWeb
      ? "Falta o endereço do Tenancy web neste computador: os botões que levam a ele ficam apagados."
      : p.lido.hoje.lidoEm === null
        ? ""
        : `Visto ${vistoAs(p.lido.hoje.lidoEm, p.agora)}.`;
  return { texto, alerta: !!velho || p.semWeb };
}

export interface Celula {
  rotulo: string;
  forte: string;
  apoio: string;
  dica?: string;
  acao?: { rotulo: string; nome: string; fazer: (() => void) | null };
}

export interface Partes {
  lido: Lido;
  conta: EstadoDaConta;
  agora: number;
  abrirLink: (url: string) => void;
  semWeb: string | null;
  abrirNoWeb: (rota: string) => void;
}

/** A agenda e, para quem cuida do dinheiro da casa, a semana; para os outros, o resto do dia. */
export function celulasDoDia(p: Partes): [Celula, Celula] {
  const [agenda, depois] = daAgenda(p);
  return [agenda, p.conta.eu && veDinheiro(p.conta.eu) ? daSemana(p) : depois];
}

const naoLeu = (estado: string, oque: string) =>
  estado === "carregando" ? { forte: "Lendo…", apoio: "" } : estado === "sem-acesso" ? { forte: `Sem acesso ${oque}`, apoio: "Peça a quem administra." } : { forte: "Sem leitura agora", apoio: "O Tenancy não respondeu." };

function daAgenda(p: Partes): [Celula, Celula] {
  const f = p.lido.agenda;
  const vazio: Celula = { rotulo: "Depois", forte: "", apoio: "" };
  if (!p.conta.eu && p.conta.fase === "fora") return [{ rotulo: "Agenda", forte: "Entre para ver a sua agenda", apoio: "" }, vazio];
  if (!f.valor) return [{ rotulo: "Agenda", ...naoLeu(p.conta.eu ? f.estado : "carregando", "à agenda") }, vazio];
  const a = f.valor;
  const hoje = hojeNaAgenda(a, p.agora);
  if (!hoje) return [{ rotulo: "Agenda", forte: "Sem leitura de hoje", apoio: "A próxima leitura traz o dia." }, vazio];
  const prox = proximo(hoje.itens, p.agora);
  const depois = fraseDoResto(resto(hoje.itens, prox, p.agora), hoje.feriado, a.fuso);
  const falha = falhaDoGoogle(a.google, a.fuso);
  const web = p.semWeb === null ? p.abrirNoWeb : null;
  const naConta = () => web?.("/minha-conta#agenda");
  const abre = prox ? toque(prox) : null;
  const acao: Celula["acao"] = abre
    ? { rotulo: "Abrir", nome: `Abrir ${prox!.titulo}`, fazer: abre.tipo === "link" ? () => p.abrirLink(abre.url) : web ? () => web(abre.rota) : null }
    : falha?.pedeTroca || a.google.estado === "sem"
      ? { rotulo: "Minha conta", nome: "Ligar a agenda do Google em Minha conta", fazer: web ? naConta : null }
      : undefined;
  return [
    {
      rotulo: "Agenda",
      forte: prox ? `${hora(prox.inicio, a.fuso)} ${prox.titulo}, ${quando(prox, p.agora)}` : semProximo(hoje.itens),
      apoio: falha?.curta ?? (prox && onde(prox) ? onde(prox) : depois ? `Depois: ${depois}` : a.google.estado === "sem" ? "A agenda do Google não está ligada." : ""),
      dica: falha?.inteira ?? (depois ? `Depois: ${depois}` : undefined),
      acao,
    },
    { rotulo: "Depois", forte: depois || "Nada mais hoje", apoio: "" },
  ];
}

function daSemana(p: Partes): Celula {
  const { eu, linhas, escolha } = p.conta;
  const casa = casaDe(eu!);
  if (escolha !== TODAS && escolha !== casa) return { rotulo: "Semana", forte: `O dinheiro da semana é de ${linhas.find((l) => l.slug === casa)?.nome ?? "outra linha"}`, apoio: "Escolha essa linha ou todas para ver." };
  const s = p.lido.semana.valor;
  if (!s) return { rotulo: "Semana", ...naoLeu(p.lido.semana.estado, "ao dinheiro da semana") };
  const web = p.semWeb === null ? p.abrirNoWeb : null;
  return {
    rotulo: "Semana",
    forte: `Entra ${reais(s.entra)}, sai ${reais(s.sai)}`,
    apoio: `De ${s.periodo}, termina em ${reais(s.saldoFim)}${s.semPontoZero ? ", saldo estimado" : ""}${s.vencidos ? `, ${s.vencidos === 1 ? "1 vencido" : `${s.vencidos} vencidos`}` : ""}`,
    acao: { rotulo: "Abrir", nome: "Abrir a Semana", fazer: web ? () => web("/financeiro/semana") : null },
  };
}
