import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { LeituraDoAgora, Respostas } from "@novasce/agora";
import { Atualizacao, CONFERIR_A_CADA_MS, faixaDe } from "@novasce/atualizar";
import { CartoesAbertos, LeituraDoQuadro } from "@novasce/quadro";
import { LeituraDoRelatorio } from "@novasce/relatorio";
import { Conta } from "@novasce/tenancy";
import { Bancada, type SessaoDaBancada } from "./bancada/bancada";
import { voltarAsQueCairam } from "./bancada/caiu";
import { cerebroDaPasta, escolhaDe } from "./bancada/cerebros";
import { FolhaNova } from "./bancada/folha-nova";
import { entregarOPedido } from "./bancada/quem-responde";
import { Grupos } from "./bancada/grupos";
import { Envios } from "./pastas/Envios";
import { ParaContinuar } from "./pastas/ParaContinuar";
import { MensagensNova } from "./mensagens/nova";
import { PaginaDasMensagens } from "./mensagens/pagina";
import { useMensagens } from "./mensagens/usar";
import { PaginaDasNotas } from "./notas/pagina";
import { NaoGravou } from "@novasce/notas";
import { CONFERIR_A_NOTA_MS, Notas } from "./notas/estado";
import { OQueAIaFez } from "./feitos/pagina";
import { OLHAR_AS_ROTINAS_MS, Rotinas, rotinasNaMemoria, type GuardaDasRotinas } from "./rotinas/estado";
import { PaginaDasRotinas } from "./rotinas/pagina";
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
import { prepararLetras } from "./cara/letras";
import { Menu, NOME_DA_PAGINA } from "./cara/Menu";
import { Ajuda } from "./cara/Ajuda";
import { Ajustes, type Aba } from "./casca/Ajustes";
import { useTemaSaindo } from "./casca/TemaDasFerramentas";
import { enderecoDosAgentes, estadoPelaUrl, type EstadoDosAgentes } from "./agentes/agentes";
import { PaginaDosAgentes } from "./agentes/pagina";
import { FaixaDoCartao, noPe, useElos } from "./agora/cartoes";
import { Comecos } from "./agora/comecar";
import { Elos, type GuardaDosElos } from "./agora/elos";
import { PaginaDoAgora } from "./agora/pagina";
import { useRespostas } from "./agora/respostas";
import type { Passada } from "./agora/uma";
import { SecaoDeLonge } from "./longe/Ajustes";
import { Longe, OLHAR_OS_PEDIDOS_MS } from "./longe/estado";
import { abrirAgentes } from "./ponte";
import { PaginaDoQuadro, type LugarNoQuadro } from "./quadro/pagina";
import { PaginaDoRelatorio } from "./relatorio/pagina";
import { FaixaDaVersao, FaixaDeAtualizar, impactoDaAtualizacao, mesmoImpacto, type Impacto } from "./casca/atualizar";
import { EstadoDaTela } from "./casca/estado";
import { ContaNosAjustes } from "./conta/nos-ajustes";
import { FaixaDaSessaoVencida, PaginaDaConta } from "./conta/pagina";
import { rotuloDaConta, useConta } from "./conta/usar";
import { Lateral, type Pagina } from "./casca/Lateral";
import { PaginaDasNovidades } from "./casca/Novidades";
import type { Escolhas, Preferencias } from "./casca/preferencias";
import { BlocoDaVersao, useAtualizacao } from "./casca/Versao";
import type { MaoDoHost } from "./mao/tipos";

const CONFERIR_A_CONTA_MS = 60_000;
/** As páginas que já têm a cara nova; as outras abrem no cartão novo com o desenho de hoje. */
const NA_CARA_NOVA: Pagina[] = ["agora", "bancada", "mensagens", "notas", "para-continuar", "envios", "fora-da-main", "relatorio", "o-que-a-ia-fez", "rotinas", "ajustes"];
/** O que só existe na cara nova; com ela desligada, estas páginas voltam ao Agora. */
const SO_NA_CARA_NOVA: Pagina[] = ["o-que-a-ia-fez", "rotinas"];

function escuroAgora(tema: Escolhas["tema"]): boolean {
  if (tema === "escuro") return true;
  if (tema === "claro") return false;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

export function App(p: {
  mao: MaoDoHost;
  preferencias: Preferencias;
  bancada?: Bancada;
  conta?: Conta;
  atualizacao?: Atualizacao;
  /** Onde fica de qual cartão cada sessão nasceu; sem ela, no armazenamento da janela. */
  guardaDosElos?: GuardaDosElos;
  criarTerminal?: CriarTerminal;
  /** Sem o relógio de 2 s: a leitura só corre pelo evento `tenancy:ler` (testes e autoteste). */
  semRelogio?: boolean;
  online?: () => boolean;
  abrirJanelaDosAgentes?: (url: string) => Promise<void>;
  /** Onde a lista das rotinas mora; sem ela, só na memória. */
  guardaDasRotinas?: GuardaDasRotinas;
}) {
  const bancada = useMemo(() => p.bancada ?? new Bancada(p.mao), [p.bancada, p.mao]);
  const grupos = useMemo(() => new Grupos(bancada), [bancada]);
  const notas = useMemo(() => new Notas(bancada), [bancada]);
  const conta = useMemo(() => p.conta ?? new Conta(p.mao.conta), [p.conta, p.mao]);
  const daConta = useConta(conta);
  const atualizacao = useMemo(() => p.atualizacao ?? new Atualizacao(p.mao.atualizacao, () => bancada.agora()), [p.atualizacao, p.mao, bancada]);
  const versao = useAtualizacao(atualizacao);
  // A leitura e a passada moram aqui: sair da página e voltar não perde nenhuma das duas.
  // Responder do Agora é só da cara nova: desligada, as folgas e as enquetes nem são lidas.
  const leitura = useMemo(() => new LeituraDoAgora((rota, linha) => conta.pedir("GET", rota, undefined, linha), () => bancada.agora(), p.preferencias.ler().caraNova), [conta, bancada]);
  const quadro = useMemo(() => new LeituraDoQuadro((rota, linha) => conta.pedir("GET", rota, undefined, linha), () => bancada.agora()), [conta, bancada]);
  const abertos = useMemo(() => new CartoesAbertos((...a) => conta.pedir(...a), () => bancada.agora(), () => void quadro.reler()), [conta, bancada, quadro]);
  // De qual cartão cada sessão nasceu. Uma que termina pede a leitura: a pergunta é sobre o cartão de agora.
  const elos = useMemo(
    () =>
      new Elos(bancada, p.guardaDosElos, () => {
        const { eu } = conta.ver();
        if (eu && p.preferencias.ler().caraNova) void leitura.ler(eu);
      }),
    [bancada, conta, leitura],
  );
  // As respostas dadas no Agora: moram aqui para a que espera sair não depender da página aberta.
  const respostas = useMemo(
    () =>
      new Respostas(
        (...a) => conta.pedir(...a),
        (f, ms) => {
          const t = setTimeout(f, ms);
          return () => clearTimeout(t);
        },
        (texto, erro) => bancada.recado(texto, erro),
        (chave, respondida) => {
          if (respondida) leitura.respondeu(chave);
          const { eu } = conta.ver();
          if (eu) void leitura.ler(eu);
          if (/^(aceite|comecar|feito):/.test(chave)) void quadro.reler();
          if (respondida && chave.startsWith("feito:")) elos.soltar(chave.slice("feito:".length));
        },
      ),
    [conta, bancada, leitura, quadro, elos],
  );
  const mensagens = useMensagens(conta, bancada);
  const relatorio = useMemo(() => new LeituraDoRelatorio(p.mao.registros, () => bancada.agora()), [p.mao, bancada]);
  const rotinas = useMemo(() => new Rotinas(bancada, p.guardaDasRotinas ?? rotinasNaMemoria()), [bancada]);
  /** O pedido da Nova sessão, só na memória: sair da página não o perde, e ele volta se a IA não o receber. */
  const [pedido, setPedido] = useState("");
  const [noQuadro, setNoQuadro] = useState<LugarNoQuadro>({ aba: "cartoes", cartao: null });
  const [passada, setPassada] = useState<Passada | null>(null);
  const [vencidaDepois, setVencidaDepois] = useState(false);
  const [escolhas, setEscolhas] = useState<Escolhas>(() => p.preferencias.ler());
  const [pagina, setPagina] = useState<Pagina>("agora");
  const [aba, setAba] = useState<Aba>("sessoes");
  const [ativa, setAtiva] = useState<string | null>(null);
  // A cara nova só existe clara; o tema escolhido fica guardado e volta com a cara de hoje.
  const nova = escolhas.caraNova;
  const escuro = !nova && escuroAgora(escolhas.tema);
  bancada.escuro = escuro;
  bancada.anotar = nova;
  bancada.comTema = escolhas.temaDasFerramentas === "ligado";
  bancada.lembrarAbertas = nova;
  // A escolha de agora, e não a de quando o app abriu: a leitura das sessões demora.
  const deAgora = useRef(escolhas);
  deAgora.current = escolhas;
  const longe = useMemo(() => new Longe(bancada, conta, () => deAgora.current), [bancada, conta]);
  const telas = useMemo(() => new Telas(bancada, p.criarTerminal ?? criarTerminalXterm, () => bancada.escuro), [bancada, p.criarTerminal]);
  const comecos = useMemo(
    () =>
      new Comecos(bancada, telas, respostas, elos, (id) => {
        setAtiva(id);
        setPagina("bancada");
      }),
    [bancada, telas, respostas, elos],
  );
  const dosCartoes = useMemo(() => ({ elos, comecos, respostas, bancada }), [elos, comecos, respostas, bancada]);
  const osElos = useElos(elos);
  const lido = useSyncExternalStore(leitura.ouvir, leitura.ver);
  const andamentos = useRespostas(respostas);
  useEffect(() => bancada.ouvir(elos.conferir), [bancada, elos]);
  const [, redesenhar] = useReducer((n: number) => n + 1, 0);
  const [foraDaMain, setForaDaMain] = useState<ForaDaMain[]>([]);
  const [orfaos, setOrfaos] = useState<Orfao[]>([]);
  const [sair, setSair] = useState<string | null>(null);
  const [naoGravou, setNaoGravou] = useState<{ motivo: string; nota: boolean; comCopia?: boolean; mensagem?: boolean } | null>(null);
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

  // Sem conta guardada, o app abre na tela de entrar, uma vez; vencida, quem avisa é a faixa do pé.
  useEffect(() => {
    void conta.abrir().then(() => {
      const e = conta.ver();
      if (e.fase === "fora" && !e.venceu && conta.temEndereco) setPagina((atual) => (atual === "agora" ? "conta" : atual));
    });
    const voltou = () => {
      if (conta.ver().semRede && conta.ver().fase === "dentro") void conta.atualizar();
    };
    // O prazo da chave pode passar com o app aberto e sem nenhum pedido.
    const conferir = () => void conta.conferir();
    window.addEventListener("online", voltou);
    window.addEventListener("focus", conferir);
    const relogio = p.semRelogio ? null : setInterval(conferir, CONFERIR_A_CONTA_MS);
    return () => {
      window.removeEventListener("online", voltou);
      window.removeEventListener("focus", conferir);
      if (relogio) clearInterval(relogio);
    };
  }, [conta, p.semRelogio]);

  useEffect(() => {
    if (!daConta.venceu) setVencidaDepois(false);
  }, [daConta.venceu]);

  // Quem entra pela tela vai para o Agora. Quem sai não deixa nada do que leu, nem a passada.
  const faseDeAntes = useRef(daConta.fase);
  useEffect(() => {
    if ((faseDeAntes.current === "entrando" || faseDeAntes.current === "fora") && daConta.fase === "dentro") setPagina((atual) => (atual === "conta" ? "agora" : atual));
    faseDeAntes.current = daConta.fase;
  }, [daConta.fase]);
  const quem = daConta.eu?.id ?? null;
  useEffect(() => {
    if (quem === null) leitura.limpar();
    setPassada(null);
  }, [quem, daConta.escolha, leitura]);
  useEffect(() => respostas.limpar(), [quem, respostas]);
  // O Quadro também: outra pessoa não herda cartão, filtro nem rascunho.
  useEffect(() => {
    quadro.so(quem);
    abertos.limpar();
    setNoQuadro({ aba: "cartoes", cartao: null });
  }, [quem, quadro, abertos]);

  useEffect(() => {
    const versaoNova = (e: Event) => {
      const aoReiniciar = !!(e as CustomEvent<{ aoReiniciar?: boolean } | undefined>).detail?.aoReiniciar;
      void impactoDaAtualizacao(bancada, aoReiniciar).then(setImpacto);
    };
    window.addEventListener("tenancy:versao-nova", versaoNova);
    return () => window.removeEventListener("tenancy:versao-nova", versaoNova);
  }, [bancada]);

  // Procura versão nova ao abrir e a cada 6 horas, calado. Nada aqui instala.
  useEffect(() => {
    void atualizacao.abrir();
    if (p.semRelogio) return;
    void atualizacao.conferir();
    const t = setInterval(() => void atualizacao.conferir(), CONFERIR_A_CADA_MS);
    return () => clearInterval(t);
  }, [atualizacao, p.semRelogio]);

  // Pronta: a faixa diz o que a troca encerra, e se refaz quando uma sessão abre ou fecha.
  const faixa = faixaDe(versao);
  const [denovo, setDenovo] = useState(false);
  const pronta = faixa === "pronta" || (denovo && faixa === "falhou" && versao.passo === "instalar");
  const abertas = bancada.abertas().map((s) => s.id).join();
  useEffect(() => {
    if (!pronta || saindo.current) return;
    let vivo = true;
    void impactoDaAtualizacao(bancada, false).then((i) => vivo && !saindo.current && setImpacto(i));
    return () => {
      vivo = false;
      setImpacto(null);
    };
  }, [pronta, abertas, bancada]);

  // O clique vale para o que a pessoa leu: se mudou desde então, a faixa diz de novo antes de fechar.
  const trocarDeVersao = async (lido: Impacto) => {
    const agora = await impactoDaAtualizacao(bancada, false);
    if (!mesmoImpacto(lido, agora)) return setImpacto(agora);
    setImpacto(null);
    setDenovo(false);
    await sairDoApp(pronta ? atualizacao.instalar : undefined);
  };

  // Os grupos moram nas notas: outro programa pode ter mudado a lista enquanto a janela estava atrás.
  useEffect(() => {
    if (!escolhas.modoAvancado) return;
    void grupos.ler();
    window.addEventListener("focus", grupos.ler);
    return () => window.removeEventListener("focus", grupos.ler);
  }, [grupos, escolhas.modoAvancado]);

  // Na cara nova, o que falta juntar olha as mesmas pastas de O que a IA fez.
  const lerForaDaMain = async () => listarForaDaMain(bancada, nova ? [p.mao.arquivos.brain(), ...(await p.mao.arquivos.repos().catch(() => []))] : []);
  const lerAgora = useRef(lerForaDaMain);
  lerAgora.current = lerForaDaMain;
  const atualizarForaDaMain = async () => setForaDaMain(await lerAgora.current());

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
      const continua = async (s: SessaoDaBancada) => {
        const c = await cerebroDaPasta(p.mao, s.pasta);
        const e = deAgora.current;
        return e.caraNova && e.modoAvancado && escolhaDe(e.porCerebro, c).caiu === "continua";
      };
      await voltarAsQueCairam(bancada, { continua, restouProcesso: achados.length > 0 });
      if (vivo) await atualizarForaDaMain();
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

  // Recado de sucesso some em 12 s, ou 30 s quando dá para desfazer; o de falha fica até "Entendi".
  const recado = bancada.recadoAtual;
  useEffect(() => {
    if (!recado || recado.erro || p.semRelogio) return;
    const t = setTimeout(() => bancada.limparRecado(), recado.desfazer ? 30_000 : 12_000);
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
  const ficou = () => {
    saindo.current = false;
    longe.saindo = false;
  };
  const sairDoApp = async (instalar?: () => Promise<boolean>, semAsNotas = false) => {
    if (saindo.current) return;
    saindo.current = true;
    longe.saindo = true;
    setSair(null);
    setNaoGravou(null);
    // A resposta que esperava o Desfazer sai agora; se o Tenancy não confirmar, a janela fica e diz.
    if (!(await respostas.despejar())) {
      ficou();
      return;
    }
    // As notas vêm antes: se alguma não gravou, nenhuma sessão fecha até a pessoa escolher.
    if (!semAsNotas) {
      try {
        await notas.caderno.despejar();
      } catch (e) {
        ficou();
        return setNaoGravou({ motivo: e instanceof Error ? e.message : String(e), nota: true, comCopia: e instanceof NaoGravou && e.comCopia });
      }
      try {
        await mensagens.despejar();
      } catch (e) {
        ficou();
        return setNaoGravou({ motivo: e instanceof Error ? e.message : String(e), nota: true, mensagem: true });
      }
    }
    elos.sairDoApp(true);
    try {
      if (bancada.abertas().length) bancada.recado("Encerrando as sessões…", false);
      // Sem a mão (ela caiu), não há o que encerrar: a janela precisa fechar igual.
      await bancada.encerrarTudo().catch(() => {});
      await bancada.despejar();
    } catch (e) {
      // A janela fica: as sessões voltam a poder abrir.
      bancada.seguir();
      elos.sairDoApp(false);
      setNaoGravou({ motivo: e instanceof Error ? e.message : String(e), nota: false });
      return;
    } finally {
      ficou();
    }
    if (!instalar) return p.mao.sair();
    if (await instalar()) return;
    // A troca falhou e o app fica: as sessões voltam a poder abrir.
    bancada.limparRecado();
    bancada.seguir();
    elos.sairDoApp(false);
  };

  useEffect(() => {
    void notas.trazerRascunhos().then((frase) => {
      if (!frase) return;
      // O aviso da abertura (o banco das sessões que não abriu) continua à vista.
      const antes = bancada.recadoAtual?.erro ? `${bancada.recadoAtual.texto} ` : "";
      bancada.recado(antes + frase, true);
    });
  }, [notas, bancada]);

  // A nota à vista se confere com o disco; a que não gravou tenta de novo de qualquer página.
  useEffect(() => {
    const conferir = () => notas.tique(pagina === "notas");
    const guardar = () => void notas.caderno.gravar();
    window.addEventListener("focus", conferir);
    window.addEventListener("blur", guardar);
    const relogio = p.semRelogio ? null : setInterval(conferir, CONFERIR_A_NOTA_MS);
    return () => {
      window.removeEventListener("focus", conferir);
      window.removeEventListener("blur", guardar);
      if (relogio) clearInterval(relogio);
    };
  }, [notas, pagina, p.semRelogio]);

  useEffect(() => {
    const caiu = (e: Event) => bancada.recado(`As sessões fecharam: ${String((e as CustomEvent<string>).detail)}. Feche e abra o Tenancy para seguir.`, true);
    window.addEventListener("tenancy:mao-caiu", caiu);
    return () => window.removeEventListener("tenancy:mao-caiu", caiu);
  }, [bancada]);

  useEffect(() => telas.ouvir(redesenhar), [telas]);
  useEffect(() => bancada.ouvir(redesenhar), [bancada]);

  useEffect(() => {
    document.documentElement.dataset.tema = nova ? "claro" : escolhas.tema;
  }, [escolhas.tema, nova]);

  useEffect(() => {
    const ler = () => telas.ler(pagina === "bancada" ? ativa : null);
    window.addEventListener("tenancy:ler", ler);
    const relogio = p.semRelogio ? null : setInterval(ler, LER_A_CADA_MS);
    return () => {
      window.removeEventListener("tenancy:ler", ler);
      if (relogio) clearInterval(relogio);
    };
  }, [telas, pagina, ativa, p.semRelogio]);

  // As rotinas ligadas, com o app aberto. Sem a cara nova ou o modo avançado, ninguém olha a hora.
  const comRotinas = nova && escolhas.modoAvancado;
  useEffect(() => {
    if (!comRotinas) return;
    const olhar = () => saindo.current || rotinas.olhar((...a) => telas.entregar(...a));
    window.addEventListener("tenancy:rotinas", olhar);
    const relogio = p.semRelogio ? null : setInterval(olhar, OLHAR_AS_ROTINAS_MS);
    return () => {
      window.removeEventListener("tenancy:rotinas", olhar);
      if (relogio) clearInterval(relogio);
    };
  }, [comRotinas, rotinas, telas, p.semRelogio]);

  // Os pedidos que foram ao Tenancy. Sem a chave, a cara nova ou o modo avançado, ninguém pergunta nada.
  const comLonge = nova && escolhas.modoAvancado && escolhas.abrirDeLonge !== null;
  useEffect(() => {
    if (!comLonge) return;
    const olhar = () => void (saindo.current || longe.olhar((...a) => telas.entregar(...a)));
    const voltou = () => {
      longe.acordou();
      olhar();
    };
    window.addEventListener("tenancy:longe", olhar);
    window.addEventListener("online", voltou);
    const relogio = p.semRelogio ? null : setInterval(olhar, OLHAR_OS_PEDIDOS_MS);
    if (relogio) olhar();
    return () => {
      window.removeEventListener("tenancy:longe", olhar);
      window.removeEventListener("online", voltou);
      if (relogio) clearInterval(relogio);
    };
  }, [comLonge, longe, telas, p.semRelogio]);

  const mudar = (e: Escolhas) => {
    const valia = longe.quem();
    if (e.caraNova && !nova) void prepararLetras();
    // Cada cara olha as suas pastas: a lista se refaz depois da troca.
    if (e.caraNova !== nova) setTimeout(() => void atualizarForaDaMain());
    p.preferencias.gravar(e);
    // Já vale para quem pergunta antes do próximo desenho: desligou, nada mais sai nem abre.
    deAgora.current = e;
    if (valia && longe.quem() !== valia) void longe.desligar();
    if (e.caraNova !== nova) {
      leitura.comRespostas(e.caraNova);
      const { eu } = conta.ver();
      if (!e.caraNova) respostas.cancelar();
      else if (eu) void leitura.ler(eu);
    }
    setEscolhas(e);
  };
  useTemaSaindo(bancada, escolhas, mudar);

  const irPara = (id: string) => {
    setAtiva(id);
    setPagina("bancada");
  };

  useEffect(() => {
    if (pagina === "fora-da-main" || pagina === "o-que-a-ia-fez") void atualizarForaDaMain();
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
  const atual: Pagina = !nova && SO_NA_CARA_NOVA.includes(pagina) ? "agora" : !sessoesVisiveis && !["agora", "quadro", "mensagens", "agentes", "notas", "ajustes", "novidades", "conta"].includes(pagina) ? "agora" : pagina;

  const sessaoAVista = (ativa && bancada.sessao(ativa) ? ativa : bancada.sessoes()[0]?.id) ?? null;
  // No Agora, a linha do cartão já diz isto.
  const doCartao = nova && atual !== "agora" ? noPe({ lido, eu: daConta.eu, elos: osElos, andamentos, sessao: atual === "bancada" ? sessaoAVista : null }) : null;

  // Pelo menu, os Ajustes abrem na primeira aba; a volta das Novidades cai na aba de onde se saiu.
  const abrirAjustes = (em: Aba = "sessoes") => {
    setAba(em);
    setPagina("ajustes");
  };

  const daLateral = {
    pagina: atual,
    ir: (para: Pagina) => (para === "ajustes" ? abrirAjustes() : setPagina(para)),
    modoAvancado: escolhas.modoAvancado,
    bancada,
    conta: rotuloDaConta(daConta),
    foraDaMain: foraDaMain.length,
    sessoes: (
      <ListaDeSessoes
        bancada={bancada}
        grupos={grupos}
        ativa={atual === "bancada" ? ativa : null}
        ir={irPara}
        recolhidos={escolhas.gruposRecolhidos}
        recolher={(gruposRecolhidos) => mudar({ ...escolhas, gruposRecolhidos })}
        abrirAjustes={() => abrirAjustes()}
      />
    ),
  };

  // A página fica no mesmo lugar da árvore nas duas caras: trocar de cara não a desmonta.
  return (
    <div className="janela" data-cara={nova ? "nova" : undefined}>
      {nova ? <Menu {...daLateral} leitura={leitura} daConta={daConta} telas={telas} /> : <Lateral {...daLateral} espaco="Brain" />}
      <main className={nova && NA_CARA_NOVA.includes(atual) ? "conteudo clara" : "conteudo"}>
        {atual === "ajustes" ? (
          <Ajustes
            escolhas={escolhas}
            mudar={(e) => {
              // Quem liga a cara nova continua diante do interruptor que acabou de ligar.
              if (e.caraNova && !escolhas.caraNova) setAba("geral");
              mudar(e);
            }}
            bancada={bancada}
            grupos={grupos}
            versao={<BlocoDaVersao atualizacao={atualizacao} novidades={() => setPagina("novidades")} />}
            regras={escolhas.modoAvancado ? <RegrasSempre bancada={bancada} /> : null}
            aba={nova ? aba : undefined}
            irParaAba={setAba}
            conta={<ContaNosAjustes e={daConta} abrir={() => setPagina("conta")} />}
            longe={<SecaoDeLonge longe={longe} eu={daConta.eu?.id ?? null} escolhas={() => deAgora.current} mudar={mudar} />}
          />
        ) : atual === "novidades" ? (
          <PaginaDasNovidades conta={conta} sistema={p.mao.sistema} instalada={versao.instalada ?? ""} agora={bancada.agora()} entrar={() => setPagina("conta")} voltar={() => setPagina("ajustes")} />
        ) : atual === "conta" ? (
          <PaginaDaConta conta={conta} agoraNao={() => setPagina("agora")} />
        ) : atual === "agora" ? (
          <PaginaDoAgora
            conta={conta}
            leitura={leitura}
            respostas={respostas}
            dosCartoes={dosCartoes}
            bancada={bancada}
            telas={telas}
            comSessoes={sessoesVisiveis}
            passada={passada}
            mudarPassada={setPassada}
            irParaSessao={irPara}
            entrar={() => setPagina("conta")}
            semRelogio={p.semRelogio}
            nova={nova}
          />
        ) : atual === "quadro" ? (
          <PaginaDoQuadro conta={conta} leitura={quadro} abertos={abertos} bancada={bancada} lugar={noQuadro} ir={setNoQuadro} entrar={() => setPagina("conta")} semRelogio={p.semRelogio} />
        ) : nova && (atual === "mensagens" || atual === "envios") ? (
          <MensagensNova
            aba={atual}
            ir={setPagina}
            comEnvios={sessoesVisiveis}
            conta={conta}
            mensagens={mensagens}
            bancada={bancada}
            prazo={escolhas.diasParaCobrar}
            mudarPrazo={(diasParaCobrar) => mudar({ ...escolhas, diasParaCobrar })}
            entrar={() => setPagina("conta")}
            semRelogio={p.semRelogio}
          />
        ) : atual === "mensagens" ? (
          <PaginaDasMensagens conta={conta} mensagens={mensagens} bancada={bancada} entrar={() => setPagina("conta")} semRelogio={p.semRelogio} />
        ) : atual === "notas" ? (
          <PaginaDasNotas notas={notas} semRelogio={p.semRelogio} nova={nova} />
        ) : atual === "agentes" ? (
          <PaginaDosAgentes estado={agentes} trazer={() => void abrirJanela("")} tentar={() => void entrarNosAgentes()} />
        ) : atual === "nova-sessao" ? (
          <FolhaNova
            bancada={bancada}
            grupos={grupos}
            escuro={escuro}
            contas={escolhas.contasDoClaude}
            aberta={irPara}
            cancelar={() => setPagina(ativa ? "bancada" : "agora")}
            escolhe={
              nova && escolhas.iaEscolhe
                ? {
                    pedido,
                    mudarPedido: setPedido,
                    sempreNoForte: escolhas.sempreNoForte,
                    leitura: relatorio,
                    entregar: (s, texto) => {
                      setPedido("");
                      return entregarOPedido(bancada, telas, s, texto, () => setPedido((outro) => (outro.trim() ? `${texto}\n\n${outro}` : texto)));
                    },
                  }
                : undefined
            }
          />
        ) : atual === "para-continuar" ? (
          <ParaContinuar bancada={bancada} aberta={irPara} entregar={(...a) => telas.entregar(...a)} semRelogio={p.semRelogio} nova={nova} longe={nova ? longe : undefined} />
        ) : atual === "envios" ? (
          <Envios bancada={bancada} prazo={escolhas.diasParaCobrar} mudarPrazo={(diasParaCobrar) => mudar({ ...escolhas, diasParaCobrar })} semRelogio={p.semRelogio} />
        ) : nova && (atual === "o-que-a-ia-fez" || atual === "fora-da-main" || atual === "relatorio") ? (
          <OQueAIaFez aba={atual} ir={setPagina} bancada={bancada} foraDaMain={foraDaMain} atualizarForaDaMain={atualizarForaDaMain} relatorio={relatorio} contas={escolhas.contasDoClaude} irParaSessao={irPara} semRelogio={p.semRelogio} />
        ) : atual === "rotinas" ? (
          <PaginaDasRotinas rotinas={rotinas} bancada={bancada} entregar={(...a) => telas.entregar(...a)} irParaSessao={irPara} />
        ) : atual === "fora-da-main" ? (
          <TelaForaDaMain bancada={bancada} lista={foraDaMain} atualizar={atualizarForaDaMain} />
        ) : atual === "relatorio" ? (
          <PaginaDoRelatorio leitura={relatorio} contas={escolhas.contasDoClaude} agora={() => bancada.agora()} semRelogio={p.semRelogio} />
        ) : atual === "bancada" ? (
          <TelaDaSessao bancada={bancada} telas={telas} ativa={sessaoAVista} ir={irPara} escuro={escuro} nova={nova} irParaPagina={setPagina} />
        ) : (
          <div className="pagina" data-pagina={atual}>
            <EstadoDaTela estado="vazio" titulo="Nada aqui" texto="Escolha um item na lateral." />
          </div>
        )}
      </main>
      {nova ? (
        <div className="cn-faixa cara" data-regiao="faixa">
          <span aria-hidden="true">{NOME_DA_PAGINA[atual]}</span>
          <Ajuda key={atual} pagina={atual} />
        </div>
      ) : null}
      <footer className="pe-da-janela">
        {sair ? (
          <FaixaDeSair
            texto={sair}
            ficar={() => setSair(null)}
            sair={() => void sairDoApp()}
          />
        ) : naoGravou ? (
          <FaixaDoNaoGravou {...naoGravou} tentar={() => void sairDoApp()} sair={() => void (naoGravou.nota ? sairDoApp(undefined, true) : p.mao.sair())} />
        ) : impacto ? (
          <FaixaDeAtualizar
            impacto={impacto}
            modo={versao.modo ?? undefined}
            depois={() => {
              setImpacto(null);
              if (pronta) atualizacao.depois();
            }}
            reabrir={() => void trocarDeVersao(impacto)}
          />
        ) : faixa && !pronta ? (
          <FaixaDaVersao estado={versao} depois={atualizacao.depois} baixar={() => void atualizacao.baixar()} trocar={() => setDenovo(true)} />
        ) : orfaos.length ? (
          <FaixaDosOrfaos bancada={bancada} orfaos={orfaos} mudar={setOrfaos} />
        ) : daConta.venceu && !vencidaDepois && atual !== "conta" && !recado ? (
          <FaixaDaSessaoVencida depois={() => setVencidaDepois(true)} entrar={() => setPagina("conta")} />
        ) : doCartao && daConta.eu && !recado?.erro && !("pergunta" in doCartao && recado?.desfazer) ? (
          <FaixaDoCartao o={doCartao} eu={daConta.eu} d={dosCartoes} semRede={daConta.semRede} />
        ) : (
          <Recado bancada={bancada} />
        )}
      </footer>
    </div>
  );
}
