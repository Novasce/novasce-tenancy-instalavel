// O Agora: a página inicial de quem entrou. Só lê o Tenancy; cada botão abre a tela
// do web que resolve, ou a sessão deste computador. Todo lugar que muda de conteúdo
// tem altura reservada: carregar, falhar e voltar não movem nada.
import { useEffect, useReducer, useState, useSyncExternalStore } from "react";
import {
  agrupar,
  casaDe,
  desatualizado,
  estadoDaLista,
  falhaDoGoogle,
  foraDaLinha,
  fraseDoResto,
  FUSO_DA_CASA,
  hojeNaAgenda,
  hora,
  itensDoTenancy,
  LIMITE_DA_LISTA,
  onde,
  porEtapa,
  primario,
  proximo,
  quando,
  reais,
  resto,
  ROTULO_DA_ETAPA,
  semProximo,
  titulo,
  toque,
  UmaPorVez,
  veDinheiro,
  visiveis,
  vistoAs,
  type EstadoDaLista,
  type ItemDoAgora,
  type LeituraDoAgora,
  type Lido,
} from "@novasce/agora";
import { seletorAparece, TODAS, type Conta, type EstadoDaConta } from "@novasce/tenancy";
import type { Bancada } from "../bancada/bancada";
import type { Telas } from "../bancada/telas";
import { useBancada } from "../casca/usar";
import { EstadoDaTela, type EstadoDaTelaId } from "../casca/estado";
import { useConta } from "../conta/usar";
import { itensDaqui } from "./daqui";
import { FecharODia } from "./fechar";
import { TelaUmaPorVez, type Passada } from "./uma";

const LER_DE_NOVO_MS = 5 * 60_000;
/** Voltar à janela lê de novo, mas não a cada troca de janela. */
const FOLGA_DO_FOCO_MS = 60_000;
const SEM_WEB = "Falta o endereço do Tenancy web neste computador. Peça a quem administra.";
const SEM_REDE = "Sem conexão: o Tenancy web abre quando ela voltar.";

export function PaginaDoAgora(p: {
  conta: Conta;
  leitura: LeituraDoAgora;
  bancada: Bancada;
  telas: Telas;
  /** Sem o modo avançado, as sessões não aparecem. */
  comSessoes: boolean;
  passada: Passada | null;
  mudarPassada: (x: Passada | null) => void;
  irParaSessao: (id: string) => void;
  entrar: () => void;
  semRelogio?: boolean;
}) {
  const conta = useConta(p.conta);
  const lido = useSyncExternalStore(p.leitura.ouvir, p.leitura.ver);
  useBancada(p.bancada);
  const [fechando, setFechando] = useState(false);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [, passou] = useReducer((n: number) => n + 1, 0);
  const { eu, linhas, escolha } = conta;
  const { mao } = p.bancada;
  const agora = p.bancada.agora();

  // Entrou, voltou à página, à janela ou à rede: lê. O relógio só redesenha as horas.
  useEffect(() => {
    if (!eu) return;
    let ultima = 0;
    const ler = () => {
      ultima = Date.now();
      void p.leitura.ler(eu);
    };
    const foco = () => {
      if (Date.now() - ultima > FOLGA_DO_FOCO_MS) ler();
    };
    ler();
    window.addEventListener("focus", foco);
    window.addEventListener("online", ler);
    const relogios = p.semRelogio ? [] : [setInterval(ler, LER_DE_NOVO_MS), setInterval(passou, 30_000)];
    return () => {
      window.removeEventListener("focus", foco);
      window.removeEventListener("online", ler);
      relogios.forEach(clearInterval);
    };
  }, [eu, p.leitura, p.semRelogio]);

  const base = mao.conta.baseDoWeb;
  /** O que impede de ir ao Tenancy web agora, ou null. */
  const semWeb = base === null ? SEM_WEB : conta.semRede ? SEM_REDE : null;
  const abrir = async (url: string): Promise<boolean> => {
    try {
      await mao.abrirNoNavegador(url);
      return true;
    } catch {
      p.bancada.recado("O navegador não abriu. Tente de novo.", true);
      return false;
    }
  };
  const abrirNoWeb = async (rota: string) => base !== null && (await abrir(base + rota));
  const levar = async (i: ItemDoAgora) => {
    if (i.leva.tipo === "web") return abrirNoWeb(i.leva.rota);
    if (i.leva.tipo === "sessao") p.irParaSessao(i.leva.id);
    return i.leva.tipo === "sessao";
  };
  /** O que impede o botão de um item, ou null. */
  const pode = (i: ItemDoAgora) => (i.leva.tipo !== "web" ? null : (semWeb ?? (i.esperaConexao ? SEM_REDE : null)));

  const todos = [...(eu ? itensDoTenancy(lido, eu) : []), ...(p.comSessoes ? itensDaqui(p.bancada, p.telas) : [])];
  const itens = visiveis(todos, escolha);
  const nomeDaLinha = (slug: string | null) => (slug === null ? "" : (linhas.find((l) => l.slug === slug)?.nome ?? ""));
  const daLista: EstadoDaLista | "fora" = itens.length ? "lista" : eu ? estadoDaLista(lido, 0) : conta.fase === "fora" || conta.fase === "entrando" ? "fora" : conta.semRede ? "sem-rede" : conta.recado ? "erro" : "carregando";
  const ler = () => void (eu ? p.leitura.ler(eu) : p.conta.atualizar());

  if (p.passada) {
    return <TelaUmaPorVez passada={p.passada} itens={itens} agora={() => p.bancada.agora()} nomeDaLinha={nomeDaLinha} pode={pode} levar={levar} sair={() => p.mudarPassada(null)} />;
  }
  if (fechando) {
    return <FecharODia bancada={p.bancada} telas={p.telas} semWeb={semWeb} abrirNoWeb={() => void abrirNoWeb("/meu-dia?fechar=1")} sair={() => setFechando(false)} />;
  }

  const cheio = primario(itens.filter((i) => pode(i) === null));
  const linha = (i: ItemDoAgora) => {
    const impede = pode(i);
    return (
      <li key={i.id} className="agora-item" data-item={i.id}>
        <span className="agora-textos">
          <strong className="uma-linha" title={i.titulo}>
            {i.titulo}
          </strong>
          <span className="explica uma-linha" title={i.apoio}>
            {i.apoio}
          </span>
        </span>
        <span className="agora-linha-do-item uma-linha explica">{seletorAparece(linhas) ? nomeDaLinha(i.linha) : ""}</span>
        <button type="button" className={i.id === cheio ? "primario" : "secundario"} disabled={impede !== null} title={impede ?? undefined} aria-label={`${i.verbo}: ${i.titulo}`} onClick={() => void levar(i)}>
          {i.verbo}
        </button>
      </li>
    );
  };
  const blocos =
    itens.length > LIMITE_DA_LISTA
      ? agrupar(itens).map((g) => ({ chave: g.rotulo, rotulo: `${g.rotulo}, ${g.itens.length}`, itens: abertos.has(g.rotulo) ? g.itens : g.aVista, escondidos: g.itens.length - g.aVista.length }))
      : porEtapa(itens).map((e) => ({ chave: e.etapa, rotulo: ROTULO_DA_ETAPA[e.etapa], itens: e.itens, escondidos: 0 }));

  return (
    <div className="pagina agora" data-pagina="agora" data-estado={daLista}>
      <header className="agora-topo" data-regiao="agora-topo">
        <div className="agora-textos">
          <span className="explica">{dataPorExtenso(agora)}</span>
          <h1 className="uma-linha">{TITULO[daLista] ?? titulo(itens.length)}</h1>
        </div>
        <div className="agora-acoes">
          {seletorAparece(linhas) ? (
            <select className="campo agora-seletor" aria-label="Linha" value={escolha} onChange={(e) => p.conta.escolher(e.target.value)}>
              <option value={TODAS}>Todas as linhas</option>
              {linhas.map((l) => (
                <option key={l.slug} value={l.slug}>
                  {l.nome}
                </option>
              ))}
            </select>
          ) : null}
          <button type="button" className="secundario" data-regiao="agora-uma" disabled={!itens.length} onClick={() => p.mudarPassada({ uma: new UmaPorVez(itens), comecou: p.bancada.agora(), acabou: null })}>
            Uma por vez
          </button>
          <button type="button" className="secundario" data-regiao="agora-fechar" onClick={() => setFechando(true)}>
            Fechar o dia
          </button>
        </div>
      </header>
      <div className="agora-aviso" data-regiao="agora-aviso">
        <Aviso lido={lido} conta={conta} agora={agora} semWeb={base === null} />
        <button type="button" className="ligacao" disabled={conta.fase !== "dentro"} onClick={ler}>
          Ler de novo
        </button>
      </div>
      <div className="agora-dia" data-regiao="agora-dia">
        <Dia lido={lido} conta={conta} agora={agora} abrirLink={(url) => void abrir(url)} semWeb={semWeb} abrirNoWeb={(rota) => void abrirNoWeb(rota)} />
      </div>
      <div className="agora-lista" data-regiao="agora-lista" data-rolagem="agora" aria-busy={daLista === "carregando"}>
        {daLista === "lista" ? (
          <>
            {blocos.map((b) => (
              <section key={b.chave}>
                <h2 className="agora-etapa">
                  <span>{b.rotulo}</span>
                  {b.escondidos > 0 ? (
                    <button type="button" className="ligacao" onClick={() => setAbertos((x) => new Set(x.has(b.chave) ? [...x].filter((y) => y !== b.chave) : [...x, b.chave]))}>
                      {abertos.has(b.chave) ? "Ver menos" : `Ver mais ${b.escondidos}`}
                    </button>
                  ) : null}
                </h2>
                <ul>{b.itens.map(linha)}</ul>
              </section>
            ))}
          </>
        ) : daLista === "carregando" ? (
          <div className="agora-esqueleto" role="status" aria-label="Lendo o que espera você">
            {[0, 1, 2].map((n) => (
              <span key={n} />
            ))}
          </div>
        ) : (
          <EstadoDaTela {...VAZIOS[daLista]} acao={daLista === "fora" ? { rotulo: "Entrar", fazer: p.entrar } : daLista === "sem-rede" || daLista === "erro" ? { rotulo: "Tentar de novo", fazer: ler } : undefined} />
        )}
        <p className="agora-fora explica">{foraDaLinha(todos, escolha, linhas)}</p>
      </div>
    </div>
  );
}

const TITULO: Partial<Record<EstadoDaLista | "fora", string>> = {
  carregando: "Lendo o seu dia",
  fora: "Agora",
  "sem-rede": "Sem conexão",
  erro: "O Tenancy não respondeu",
  "sem-permissao": "Agora",
};

const VAZIOS: Record<Exclude<EstadoDaLista, "lista" | "carregando"> | "fora", { estado: EstadoDaTelaId; titulo: string; texto: string }> = {
  vazio: { estado: "vazio", titulo: "Tudo em dia", texto: "Quando algo precisar de você, aparece aqui." },
  "sem-rede": { estado: "offline", titulo: "Não dá para saber o que espera você", texto: "O Tenancy não foi alcançado. Confira a internet; a leitura volta sozinha com a conexão." },
  erro: { estado: "erro", titulo: "Não dá para saber o que espera você", texto: "A leitura falhou ou veio fora do formato. Tente de novo daqui a pouco." },
  "sem-permissao": { estado: "sem-permissao", titulo: "O Hoje não está liberado para a sua conta", texto: "Peça a quem administra o acesso ao Hoje no Tenancy web." },
  fora: { estado: "sem-permissao", titulo: "Entre para ver o que espera você", texto: "É a mesma conta do Tenancy web." },
};

function dataPorExtenso(ms: number): string {
  const d = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO_DA_CASA, weekday: "long", day: "numeric", month: "long" }).format(ms);
  return d[0].toUpperCase() + d.slice(1);
}

/** Uma linha só, sempre no lugar: o que falhou, ou a hora da leitura. */
function Aviso(p: { lido: Lido; conta: EstadoDaConta; agora: number; semWeb: boolean }) {
  const velho = p.conta.eu ? desatualizado(p.lido) : null;
  const texto = velho
    ? `${velho.motivo === "rede" ? "Sem conexão." : "Parte da leitura falhou."}${velho.desde === null ? "" : ` O que aparece foi visto ${vistoAs(velho.desde, p.agora)}.`}`
    : p.semWeb
      ? "Falta o endereço do Tenancy web neste computador: os botões que levam a ele ficam apagados."
      : p.lido.hoje.lidoEm === null
        ? ""
        : `Visto ${vistoAs(p.lido.hoje.lidoEm, p.agora)}.`;
  return (
    <span className={velho || p.semWeb ? "uma-linha alerta-texto" : "uma-linha explica"} role="status" title={texto}>
      {texto}
    </span>
  );
}

interface Celula {
  rotulo: string;
  forte: string;
  apoio: string;
  dica?: string;
  acao?: { rotulo: string; nome: string; fazer: (() => void) | null };
}

/** A agenda e, para quem cuida do dinheiro da casa, a semana; para os outros, o resto do dia. As duas caixas não mudam de tamanho. */
function Dia(p: { lido: Lido; conta: EstadoDaConta; agora: number; abrirLink: (url: string) => void; semWeb: string | null; abrirNoWeb: (rota: string) => void }) {
  const { eu } = p.conta;
  const [agenda, depois] = daAgenda(p);
  const caixas = [agenda, eu && veDinheiro(eu) ? daSemana(p) : depois];
  return caixas.map((c, n) => (
    <section key={n} className="agora-caixa" data-regiao={n ? "agora-caixa-2" : "agora-caixa-1"} aria-label={c.rotulo}>
      <span className="agora-textos">
        <span className="rotulo-de-campo">{c.rotulo.toUpperCase()}</span>
        <strong className="uma-linha" title={c.forte}>
          {c.forte}
        </strong>
        <span className="explica uma-linha" title={c.dica ?? c.apoio}>
          {c.apoio}
        </span>
      </span>
      {c.acao ? (
        <button type="button" className="secundario" aria-label={c.acao.nome} disabled={!c.acao.fazer} title={c.acao.fazer ? undefined : (p.semWeb ?? undefined)} onClick={() => c.acao?.fazer?.()}>
          {c.acao.rotulo}
        </button>
      ) : null}
    </section>
  ));
}

type Partes = Parameters<typeof Dia>[0];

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
