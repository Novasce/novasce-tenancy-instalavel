import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Bancada } from "./bancada/bancada";
import { FolhaNova } from "./bancada/folha-nova";
import { ParaContinuar } from "./pastas/ParaContinuar";
import { ATUALIZAR_FORA_DA_MAIN_MS, TelaForaDaMain } from "./bancada/fora-da-main";
import { listarForaDaMain, type ForaDaMain } from "./bancada/guardas";
import { FaixaDeSair, FaixaDoNaoGravou, FaixaDosOrfaos, perguntaDeSair, Recado } from "./bancada/pe";
import { protegidosDoHost } from "./bancada/processos";
import { MARCA } from "./bancada/bancada";
import { orfaos as acharOrfaos, type Orfao } from "@novasce/sessoes";
import { ListaDeSessoes } from "./bancada/lista/ListaDeSessoes";
import { RegrasSempre } from "./bancada/regras";
import { TelaDaSessao } from "./bancada/sessao";
import { Telas } from "./bancada/telas";
import { LER_A_CADA_MS } from "./bancada/tela";
import { criarTerminalXterm, type CriarTerminal } from "./bancada/terminal";
import { Ajustes } from "./casca/Ajustes";
import { enderecoDosAgentes, estadoPelaUrl, type EstadoDosAgentes } from "./agentes/agentes";
import { PaginaDosAgentes } from "./agentes/pagina";
import { abrirAgentes } from "./ponte";
import { FaixaDeAtualizar, impactoDaAtualizacao, type Impacto } from "./casca/atualizar";
import { EstadoDaTela } from "./casca/estado";
import { Lateral, type Pagina } from "./casca/Lateral";
import type { Escolhas, Preferencias } from "./casca/preferencias";
import type { MaoDoHost } from "./mao/tipos";

function escuroAgora(tema: Escolhas["tema"]): boolean {
  if (tema === "escuro") return true;
  if (tema === "claro") return false;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

export function App(p: {
  mao: MaoDoHost;
  preferencias: Preferencias;
  bancada?: Bancada;
  criarTerminal?: CriarTerminal;
  /** Sem o relógio de 2 s: a leitura só corre pelo evento `tenancy:ler` (testes e autoteste). */
  semRelogio?: boolean;
  online?: () => boolean;
  abrirJanelaDosAgentes?: (url: string) => Promise<void>;
}) {
  const bancada = useMemo(() => p.bancada ?? new Bancada(p.mao), [p.bancada, p.mao]);
  const [escolhas, setEscolhas] = useState<Escolhas>(() => p.preferencias.ler());
  const [pagina, setPagina] = useState<Pagina>("agentes");
  const [ativa, setAtiva] = useState<string | null>(null);
  const escuro = escuroAgora(escolhas.tema);
  bancada.escuro = escuro;
  const telas = useMemo(() => new Telas(bancada, p.criarTerminal ?? criarTerminalXterm, () => escuro), [bancada, p.criarTerminal]);
  const [, redesenhar] = useReducer((n: number) => n + 1, 0);
  const [foraDaMain, setForaDaMain] = useState<ForaDaMain[]>([]);
  const [orfaos, setOrfaos] = useState<Orfao[]>([]);
  const [sair, setSair] = useState<string | null>(null);
  const [naoGravou, setNaoGravou] = useState<string | null>(null);
  const saindo = useRef(false);
  const [impacto, setImpacto] = useState<Impacto | null>(null);
  const [agentes, setAgentes] = useState<EstadoDosAgentes>("abrindo");
  const abrirJanela = p.abrirJanelaDosAgentes ?? abrirAgentes;

  // A aba Agentes entra sem digitar: troca o login do OS por um código e abre a janela do web.
  const entrarNosAgentes = async () => {
    if (!(p.online ?? (() => navigator.onLine))()) return setAgentes("offline");
    if (!(await p.mao.cofre.temLogin())) return setAgentes("sem-login");
    setAgentes("abrindo");
    const troca = await p.mao.cofre.trocar();
    if ("falha" in troca) {
      return setAgentes(troca.falha === "sem-rede" ? "offline" : troca.falha === "sem-login" ? "sem-login" : troca.falha === "sessao-vencida" ? "vencida" : "recusado");
    }
    await abrirJanela(enderecoDosAgentes(p.mao.baseDoWeb(), troca.codigo));
    setAgentes("aberta");
  };

  useEffect(() => {
    void entrarNosAgentes();
    const navegou = (e: Event) => {
      if (estadoPelaUrl(String((e as CustomEvent<string>).detail)) === "vencida") setAgentes("vencida");
    };
    const fechou = () => setAgentes("fechada");
    window.addEventListener("agentes:navegou", navegou);
    window.addEventListener("agentes:fechou", fechou);
    return () => {
      window.removeEventListener("agentes:navegou", navegou);
      window.removeEventListener("agentes:fechou", fechou);
    };
  }, [p.mao]);

  useEffect(() => {
    const versaoNova = (e: Event) => {
      const aoReiniciar = !!(e as CustomEvent<{ aoReiniciar?: boolean } | undefined>).detail?.aoReiniciar;
      void impactoDaAtualizacao(bancada, aoReiniciar).then(setImpacto);
    };
    window.addEventListener("tenancy:versao-nova", versaoNova);
    return () => window.removeEventListener("tenancy:versao-nova", versaoNova);
  }, [bancada]);

  const atualizarForaDaMain = async () => setForaDaMain(await listarForaDaMain(bancada));

  // Ao abrir: as sessões do banco voltam (só o shell sobe), os órfãos de uma
  // abertura anterior são achados e o Trabalho fora da main é lido.
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const tabela = await p.mao.processos.tabela();
      const prot = await protegidosDoHost(p.mao);
      const achados = acharOrfaos(tabela, prot, { marca: MARCA, pacoteDoApp: "com.novasce.Tenancy" });
      if (vivo) setOrfaos(achados);
      await bancada.restaurar();
      if (vivo) setForaDaMain(await listarForaDaMain(bancada));
    })();
    return () => {
      vivo = false;
    };
  }, [bancada, p.mao]);

  useEffect(() => {
    if (p.semRelogio) return;
    const t = setInterval(() => void atualizarForaDaMain(), ATUALIZAR_FORA_DA_MAIN_MS);
    return () => clearInterval(t);
  }, [bancada, p.semRelogio]);

  // Recado de sucesso some em 12 s; o de falha fica até "Entendi".
  const recado = bancada.recadoAtual;
  useEffect(() => {
    if (!recado || recado.erro || p.semRelogio) return;
    const t = setTimeout(() => bancada.limparRecado(), 12_000);
    return () => clearTimeout(t);
  }, [recado, bancada, p.semRelogio]);

  // Sair com agentes abertos pergunta uma vez; sem agente, encerra o resto e sai.
  useEffect(() => {
    const pedir = () => {
      if (saindo.current) return;
      const pergunta = perguntaDeSair(bancada);
      if (pergunta) setSair(pergunta);
      else void sairDoApp();
    };
    window.addEventListener("tenancy:sair", pedir);
    return () => window.removeEventListener("tenancy:sair", pedir);
  }, [bancada, p.mao]);

  // Shell e comando também têm filhos: a árvore sai antes da janela, senão quem
  // ignora o HUP ficaria rodando. Fechar de novo no meio não atropela o prazo.
  const sairDoApp = async () => {
    if (saindo.current) return;
    saindo.current = true;
    setSair(null);
    setNaoGravou(null);
    try {
      if (bancada.abertas().length) bancada.recado("Encerrando as sessões…", false);
      // Sem a mão (ela caiu), não há o que encerrar: a janela precisa fechar igual.
      await bancada.encerrarTudo().catch(() => {});
      await bancada.despejar();
    } catch (e) {
      // A janela fica: as sessões voltam a poder abrir.
      bancada.seguir();
      setNaoGravou(e instanceof Error ? e.message : String(e));
      return;
    } finally {
      saindo.current = false;
    }
    await p.mao.sair();
  };

  useEffect(() => {
    const caiu = (e: Event) => bancada.recado(`As sessões fecharam: ${String((e as CustomEvent<string>).detail)}. Feche e abra o Tenancy para seguir.`, true);
    window.addEventListener("tenancy:mao-caiu", caiu);
    return () => window.removeEventListener("tenancy:mao-caiu", caiu);
  }, [bancada]);

  useEffect(() => telas.ouvir(redesenhar), [telas]);
  useEffect(() => bancada.ouvir(redesenhar), [bancada]);

  useEffect(() => {
    document.documentElement.dataset.tema = escolhas.tema;
  }, [escolhas.tema]);

  useEffect(() => {
    const ler = () => telas.ler(pagina === "bancada" ? ativa : null);
    window.addEventListener("tenancy:ler", ler);
    const relogio = p.semRelogio ? null : setInterval(ler, LER_A_CADA_MS);
    return () => {
      window.removeEventListener("tenancy:ler", ler);
      if (relogio) clearInterval(relogio);
    };
  }, [telas, pagina, ativa, p.semRelogio]);

  const mudar = (e: Escolhas) => {
    p.preferencias.gravar(e);
    setEscolhas(e);
  };

  const irPara = (id: string) => {
    setAtiva(id);
    setPagina("bancada");
  };

  useEffect(() => {
    if (pagina === "fora-da-main") void atualizarForaDaMain();
  }, [pagina]);

  useEffect(() => {
    const teclas = (e: KeyboardEvent) => {
      if (!escolhas.modoAvancado || !e.ctrlKey || !e.shiftKey) return;
      if (e.key === "T") {
        e.preventDefault();
        setPagina("nova-sessao");
      }
    };
    window.addEventListener("keydown", teclas);
    return () => window.removeEventListener("keydown", teclas);
  }, [escolhas.modoAvancado]);

  const sessoesVisiveis = escolhas.modoAvancado;
  const atual: Pagina = !sessoesVisiveis && pagina !== "agentes" && pagina !== "ajustes" ? "agentes" : pagina;

  return (
    <div className="janela">
      <Lateral
        pagina={atual}
        ir={setPagina}
        modoAvancado={escolhas.modoAvancado}
        bancada={bancada}
        espaco="Brain"
        conta={p.mao.tipo === "ensaio" ? "lia" : "Sem login"}
        foraDaMain={foraDaMain.length}
        sessoes={<ListaDeSessoes bancada={bancada} ativa={atual === "bancada" ? ativa : null} ir={irPara} />}
      />
      <main className="conteudo">
        {atual === "ajustes" ? (
          <Ajustes escolhas={escolhas} mudar={mudar} bancada={bancada} regras={escolhas.modoAvancado ? <RegrasSempre bancada={bancada} /> : null} />
        ) : atual === "agentes" ? (
          <PaginaDosAgentes estado={agentes} trazer={() => void abrirJanela("")} tentar={() => void entrarNosAgentes()} />
        ) : atual === "nova-sessao" ? (
          <FolhaNova bancada={bancada} escuro={escuro} contas={escolhas.contasDoClaude} aberta={irPara} cancelar={() => setPagina(ativa ? "bancada" : "agentes")} />
        ) : atual === "para-continuar" ? (
          <ParaContinuar bancada={bancada} aberta={irPara} entregar={(...a) => telas.entregar(...a)} />
        ) : atual === "fora-da-main" ? (
          <TelaForaDaMain bancada={bancada} lista={foraDaMain} atualizar={atualizarForaDaMain} />
        ) : atual === "bancada" ? (
          <TelaDaSessao bancada={bancada} telas={telas} ativa={(ativa && bancada.sessao(ativa) ? ativa : bancada.sessoes()[0]?.id) ?? null} ir={irPara} escuro={escuro} />
        ) : (
          <div className="pagina" data-pagina={atual}>
            <EstadoDaTela estado="vazio" titulo="Nada aqui" texto="Escolha um item na lateral." />
          </div>
        )}
      </main>
      <footer className="pe-da-janela">
        {sair ? (
          <FaixaDeSair
            texto={sair}
            ficar={() => setSair(null)}
            sair={() => void sairDoApp()}
          />
        ) : naoGravou ? (
          <FaixaDoNaoGravou motivo={naoGravou} tentar={() => void sairDoApp()} sair={() => void p.mao.sair()} />
        ) : impacto ? (
          <FaixaDeAtualizar
            impacto={impacto}
            depois={() => setImpacto(null)}
            reabrir={async () => {
              setImpacto(null);
              await sairDoApp();
            }}
          />
        ) : orfaos.length ? (
          <FaixaDosOrfaos bancada={bancada} orfaos={orfaos} mudar={setOrfaos} />
        ) : (
          <Recado bancada={bancada} />
        )}
      </footer>
    </div>
  );
}
