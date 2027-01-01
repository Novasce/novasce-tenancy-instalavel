// A página Notas: a árvore e a busca de um lado, a nota do outro. O que avisa (conflito, nota
// que sumiu, disco que recusou) vem por cima do pé da nota, sem mover nada.
import { alvoRelativo, fraseDoErro, nomeDaNota, type Folha } from "@novasce/notas";
import type { Aviso } from "@novasce/editor";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Cabeca } from "../cara/Pagina";
import { EstadoDaTela } from "../casca/estado";
import { LER_AS_PASTAS_A_CADA_MS } from "../pastas/comum";
import { Arvore } from "./arvore";
import { FolhaDoLugar, type PedidoDeLugar } from "./folha-do-lugar";
import { LETRAS_PARA_O_TEXTO, type Achados, type Notas } from "./estado";
import "./notas.css";
import "./cara.css";

const ESPERA_DA_BUSCA_MS = 250;

const SITUACAO: Record<Folha["situacao"], string> = {
  nova: "Ainda sem texto",
  gravada: "Gravada",
  "por-gravar": "Gravando",
  erro: "Não gravou",
  conflito: "Mudou no disco",
  sumiu: "Saiu do lugar",
  "so-leitura": "Só para ler",
  recuperada: "Por recuperar",
};

/** O endereço de um link de fora, só da web e de e-mail; o resto é nulo. */
function enderecoDeFora(href: string): string | null {
  try {
    const url = new URL(href);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

const comMaiuscula = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function PaginaDasNotas(p: { notas: Notas; semRelogio?: boolean; nova?: boolean }) {
  const { notas } = p;
  useSyncExternalStore(notas.ouvir, notas.ver);
  const [pedido, setPedido] = useState<PedidoDeLugar | null>(null);
  const estado = notas.caderno.ver();
  const { bancada } = notas;

  useEffect(() => {
    const reler = () => void notas.reler();
    reler();
    window.addEventListener("focus", reler);
    const relogio = p.semRelogio ? null : setInterval(() => document.visibilityState === "visible" && reler(), LER_AS_PASTAS_A_CADA_MS);
    return () => {
      window.removeEventListener("focus", reler);
      if (relogio) clearInterval(relogio);
    };
  }, [notas, p.semRelogio]);

  const daAberta = estado.fase === "nada" ? null : estado.fase === "aberta" ? { raiz: estado.folha.raiz, caminho: estado.folha.caminho } : { raiz: estado.raiz, caminho: estado.caminho };
  const leituras = notas.espacos.map((e) => notas.leituras.get(e.raiz));
  const prontas = leituras.flatMap((l) => (l?.fase === "pronta" ? [l] : []));
  const lendo = leituras.some((l) => !l || l.fase === "carregando");
  const erro = leituras.find((l) => l?.fase === "erro");
  const semNotas = prontas.length === leituras.length && prontas.every((l) => l.valor.lista.notas.length === 0);
  const semPasta = notas.espacos.some((e) => e.pessoal && notas.do(e.raiz)?.lista.existe === false);
  const falhou = prontas.find((l) => l.falhou)?.falhou;
  const porGravar = notas.caderno.porGravar().filter((f) => f.caminho !== daAberta?.caminho || f.raiz !== daAberta.raiz);
  const porRecuperar = notas.caderno.porRecuperar().filter((r) => r.caminho !== daAberta?.caminho || r.raiz !== daAberta.raiz);
  const abrirORecuperado = () => (notas.mostrarNaArvore(porRecuperar[0].raiz, porRecuperar[0].caminho), void notas.abrir(porRecuperar[0].raiz, porRecuperar[0].caminho));
  const aviso = porGravar.length
    ? null
    : falhou
      ? "A lista não se atualizou"
      : prontas.some((l) => l.valor.lista.cortou)
        ? "Notas demais: a lista está cortada"
        : prontas.some((l) => l.valor.lista.fechadas > 0)
          ? "Há pasta que o sistema não abre"
          : "";
  const nova = (nome = "") => setPedido({ tipo: "nova", nome, ...notas.pastaDaNova() });

  const acoes = (
    <>
      <button type="button" className="secundario" onClick={() => void notas.abrirHoje()}>
        Nota de hoje
      </button>
      <button type="button" className="secundario" onClick={() => nova()}>
        Nova nota
      </button>
    </>
  );

  return (
    <div className={p.nova ? "notas cara cn-pagina" : "notas"} data-pagina="notas">
      {p.nova ? (
        <Cabeca titulo="Onde você escreve" lendo={lendo || estado.fase === "abrindo" || (estado.fase === "aberta" && estado.folha.mudando)}>
          {acoes}
        </Cabeca>
      ) : null}
      <aside className="notas-lado" data-regiao="lado-das-notas" aria-label="As notas">
        <input className="campo" type="search" aria-label="Procurar nas notas" placeholder="Procurar" value={notas.busca} onChange={(e) => notas.procurar(e.target.value)} />
        <div className="segmentado" role="group" aria-label="Onde procurar">
          {(["nome", "texto"] as const).map((o) => (
            <button key={o} type="button" className={notas.onde === o ? "chip ativo" : "chip"} aria-pressed={notas.onde === o} onClick={() => notas.procurar(notas.busca, o)}>
              {o === "nome" ? "No nome" : "No texto"}
            </button>
          ))}
        </div>
        <div className="notas-lista">
          {notas.busca.trim() ? (
            <Resultados notas={notas} semRelogio={p.semRelogio} />
          ) : prontas.length ? (
            <Arvore notas={notas} aberta={daAberta} nova={p.nova} />
          ) : (
            <p className="notas-recado" data-regiao="lista-das-notas" aria-busy={lendo}>
              {lendo ? "Lendo as notas" : erro?.fase === "erro" ? `As notas não abriram: ${fraseDoErro(erro.motivo, bancada.mao.sistema)}.` : "Nenhuma pasta de notas"}
            </p>
          )}
        </div>
        {porGravar.length ? (
          <button type="button" className="linha-reservada alerta-texto notas-aviso" title="Abrir a nota" onClick={() => void notas.abrir(porGravar[0].raiz, porGravar[0].caminho)}>
            {porGravar.length === 1 ? `Por gravar: ${nomeDaNota(porGravar[0].caminho)}` : `${porGravar.length} notas por gravar`}
          </button>
        ) : porRecuperar.length ? (
          <button type="button" className="linha-reservada alerta-texto notas-aviso uma-linha" title="Ver o texto que não foi gravado" onClick={abrirORecuperado}>
            {porRecuperar.length === 1 ? `Por recuperar: ${nomeDaNota(porRecuperar[0].caminho)}` : `${porRecuperar.length} textos por recuperar`}
          </button>
        ) : (
          <p className="linha-reservada notas-aviso" aria-live="polite">
            {aviso}
          </p>
        )}
        {p.nova ? null : <div className="notas-acoes">{acoes}</div>}
      </aside>
      <section className="notas-folha" data-regiao="folha-da-nota">
        {estado.fase === "aberta" ? (
          <NotaAberta notas={notas} folha={estado.folha} pedir={setPedido} nova={p.nova} />
        ) : (
          <>
            <header className="notas-topo" />
            {estado.fase === "abrindo" ? (
              <div className="notas-texto" aria-busy="true" />
            ) : estado.fase === "sumiu" ? (
              <EstadoDaTela
                estado="erro"
                titulo={`A nota ${nomeDaNota(estado.caminho)} não está mais lá`}
                texto="Alguém a mudou de lugar ou de nome fora daqui. Procure pelo nome, ao lado."
                acao={{ rotulo: "Ler a lista de novo", fazer: () => (notas.caderno.fechar(), void notas.reler()) }}
              />
            ) : estado.fase === "falhou" ? (
              <EstadoDaTela estado="erro" titulo={`A nota ${nomeDaNota(estado.caminho)} não abriu`} texto={`${comMaiuscula(estado.motivo)}.`} acao={{ rotulo: "Tentar de novo", fazer: () => void notas.abrir(estado.raiz, estado.caminho) }} />
            ) : porRecuperar.length ? (
              <EstadoDaTela
                estado="vazio"
                titulo="Há texto seu que não foi gravado"
                texto="O Tenancy fechou antes. O texto está guardado neste computador, e nada vai à nota até você escolher."
                acao={{ rotulo: "Ver o texto", fazer: abrirORecuperado }}
              />
            ) : (
              <EstadoDaTela
                estado="vazio"
                titulo={semNotas ? "Nenhuma nota ainda" : "Nenhuma nota aberta"}
                texto={semNotas ? `A primeira pode ser a de hoje.${semPasta ? " A pasta Brain nasce com ela, na sua pasta pessoal." : ""}` : "Escolha uma nota ao lado, ou comece pela de hoje."}
                acao={{ rotulo: "Abrir a nota de hoje", fazer: () => void notas.abrirHoje() }}
              />
            )}
          </>
        )}
      </section>
      {pedido ? <FolhaDoLugar notas={notas} pedido={pedido} fechar={() => setPedido(null)} /> : null}
    </div>
  );
}

function Resultados(p: { notas: Notas; semRelogio?: boolean }) {
  const { notas } = p;
  const termo = notas.busca.trim();
  const [falha, setFalha] = useState<string | null>(null);
  const noTexto = notas.onde === "texto";
  useEffect(() => {
    if (!noTexto || termo.length < LETRAS_PARA_O_TEXTO) return;
    const t = setTimeout(
      () =>
        void notas.procurarNoTexto().then(
          () => setFalha(null),
          (e: unknown) => setFalha(fraseDoErro(e, notas.bancada.mao.sistema)),
        ),
      p.semRelogio ? 0 : ESPERA_DA_BUSCA_MS,
    );
    return () => clearTimeout(t);
  }, [notas, termo, noTexto, p.semRelogio]);
  const achados: Achados | null = noTexto ? notas.noTexto : notas.achadosPeloNome();
  const linha =
    noTexto && termo.length < LETRAS_PARA_O_TEXTO
      ? `Escreva ${LETRAS_PARA_O_TEXTO} letras ou mais`
      : falha && noTexto
        ? `Não procurei: ${falha}`
        : !achados || (noTexto && achados.de !== termo)
          ? "Procurando"
          : achados.itens.length === 0
            ? "Nada com esse texto"
            : achados.mais
              ? `As ${achados.itens.length} primeiras`
              : achados.itens.length === 1
                ? "1 nota"
                : `${achados.itens.length} notas`;
  return (
    <div className="notas-resultados" data-regiao="resultados">
      <p className="linha-reservada" aria-live="polite" title={linha}>
        {linha}
      </p>
      <div className="notas-achados">
        {(achados?.itens ?? []).map((a) => (
          <button
            key={`${a.raiz}\n${a.caminho}`}
            type="button"
            className="notas-achado"
            title={notas.lugar(a.raiz, a.caminho)}
            onClick={() => {
              notas.mostrarNaArvore(a.raiz, a.caminho);
              void notas.abrir(a.raiz, a.caminho, a.linha);
            }}
          >
            <span className="uma-linha">{nomeDaNota(a.caminho)}</span>
            <span className="uma-linha explica">{a.sobre}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function NotaAberta(p: { notas: Notas; folha: Folha; pedir: (x: PedidoDeLugar) => void; nova?: boolean }) {
  const { notas, folha } = p;
  const { raiz, caminho, situacao } = folha;
  const preso = folha.mudando || (situacao !== "gravada" && situacao !== "por-gravar");
  return (
    <>
      <header className="notas-topo" data-regiao="topo-da-nota">
        <p className="notas-trilha uma-linha" title={`${notas.lugar(raiz, caminho)} / ${nomeDaNota(caminho)}`}>
          <span className="explica">
            {notas.lugar(raiz, caminho)}
            <span className="notas-barra"> / </span>
          </span>
          <strong>{nomeDaNota(caminho)}</strong>
        </p>
        <span className={situacao === "erro" || situacao === "conflito" || situacao === "sumiu" || situacao === "recuperada" ? "notas-situacao alerta-texto" : "notas-situacao"} data-regiao="situacao" aria-live="polite">
          {folha.mudando ? "Acertando os links" : SITUACAO[situacao]}
        </span>
        <button type="button" className="secundario" disabled={preso} onClick={() => p.pedir({ tipo: "renomear", raiz, caminho })}>
          Renomear
        </button>
        <button type="button" className="secundario" disabled={preso} onClick={() => p.pedir({ tipo: "mover", raiz, caminho })}>
          Mover
        </button>
      </header>
      <TextoDaNota notas={notas} folha={folha} pedir={p.pedir} />
    </>
  );
}

const VISAO_PARADA = { estado: "vazio", recado: "As visões do Tenancy ainda não abrem aqui. O bloco continua na nota, como está." } as const;

function TextoDaNota(p: { notas: Notas; folha: Folha; pedir: (x: PedidoDeLugar) => void }) {
  const { notas, folha } = p;
  const { caderno, bancada } = notas;
  const casa = useRef<HTMLDivElement>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [pronto, setPronto] = useState(notas.editor !== null);
  const [ocupado, setOcupado] = useState(false);
  const [comparando, setComparando] = useState(false);
  const soLeitura = folha.situacao === "so-leitura" || folha.mudando;

  const ouvir = (a: Aviso) => {
    const e = caderno.ver();
    if (e.fase !== "aberta") return;
    const { raiz, caminho } = e.folha;
    const abrirAlvo = (alvo: string) => {
      if (alvo.trim() === "") return;
      const achada = notas.acharAlvo(raiz, alvo);
      if (achada) return void notas.abrir(achada.raiz, achada.caminho);
      if (/\.(?!md$)[a-z0-9]{1,5}$/i.test(alvo)) return bancada.recado("O app ainda não abre este tipo de arquivo.", true);
      // Clicar não cria nada: abre a folha com o nome, e quem cria é a pessoa.
      const nova = notas.pastaDaNova();
      const barra = alvo.lastIndexOf("/");
      p.pedir({ tipo: "nova", raiz: nova.raiz, nome: nomeDaNota(alvo), pasta: barra < 0 ? nova.pasta : alvo.slice(0, barra) });
    };
    if (a.tipo === "mudou") caderno.escreveu(a.texto);
    else if (a.tipo === "mexeu") caderno.mexeu();
    else if (a.tipo === "rascunho") caderno.rascunhar();
    else if (a.tipo === "link") abrirAlvo(a.alvo);
    else if (a.tipo === "criar") p.pedir({ tipo: "nova", ...notas.pastaDaNova(), nome: a.nome });
    else if (a.tipo === "url") {
      if (!/^[a-z][a-z0-9+.-]*:/i.test(a.href) && !a.href.startsWith("//")) {
        const alvo = alvoRelativo(caminho, a.href);
        return alvo === null ? bancada.recado("Este link leva para fora das notas.", true) : abrirAlvo(alvo);
      }
      const url = enderecoDeFora(a.href);
      if (!url) return bancada.recado("O app só abre links da web e de e-mail.", true);
      void bancada.mao.abrirNoNavegador(url).catch(() => bancada.recado("O navegador não abriu.", true));
    } else if (a.tipo === "pedirVisao") notas.editor?.editor.visoes([[a.chave, VISAO_PARADA]]);
    else if (a.tipo === "erro") console.error("a prévia da nota falhou:", a.texto);
  };
  // O editor nasce uma vez e fala sempre com a tela de agora.
  const ouvinte = useRef(ouvir);
  ouvinte.current = ouvir;

  useEffect(() => {
    if (pronto) return;
    let vivo = true;
    void import("@novasce/editor").then(
      ({ criarEditor }) => {
        if (!vivo) return;
        notas.editor ??= { editor: criarEditor((a) => notas.aoAvisar(a)), mostra: null };
        setPronto(true);
      },
      () => vivo && setFalha("O editor não carregou. Feche e abra o Tenancy para tentar de novo."),
    );
    return () => {
      vivo = false;
    };
  }, [notas, pronto]);

  useEffect(() => {
    const e = notas.editor;
    if (!e || !casa.current) return;
    notas.aoAvisar = (a) => ouvinte.current(a);
    if (e.mostra === folha.id) {
      e.editor.mostrarEm(casa.current);
      e.editor.trocar(folha.texto);
      e.editor.soLeitura(soLeitura);
    } else {
      e.editor.abrir(folha.texto, soLeitura);
      e.mostra = folha.id;
      e.editor.mostrarEm(casa.current);
      if (folha.situacao === "nova") e.editor.irPara(Number.MAX_SAFE_INTEGER);
    }
    if (notas.irPara !== null) e.editor.irPara(notas.irPara);
    notas.irPara = null;
    setComparando(false);
    return caderno.ligar(e.editor);
  }, [notas, caderno, folha.id, pronto]);

  useEffect(() => notas.editor?.editor.soLeitura(soLeitura), [notas, soLeitura, pronto]);

  // Abrir de novo a mesma nota por um resultado da busca só leva à linha.
  useEffect(() => {
    if (notas.irPara === null || !notas.editor || notas.editor.mostra !== folha.id) return;
    notas.editor.editor.irPara(notas.irPara);
    notas.irPara = null;
  });

  useEffect(() => {
    const pessoal = notas.espaco(folha.raiz).pessoal;
    const listas = notas.espacos.filter((e) => e.raiz === folha.raiz || pessoal);
    notas.editor?.editor.notas(
      listas.flatMap((e) => (notas.do(e.raiz)?.lista.notas ?? []).map((n) => ({ nome: nomeDaNota(n.caminho), caminho: n.caminho, pasta: notas.lugar(e.raiz, n.caminho) }))),
    );
  }, [notas, notas.geracao, folha.raiz, pronto]);

  const escolher = async (f: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true);
    try {
      await f();
      setComparando(false);
    } catch (e) {
      bancada.recado(`Não deu certo: ${fraseDoErro(e, bancada.mao.sistema)}.`, true);
    } finally {
      setOcupado(false);
    }
  };
  const partesDaHora = (ms: number) => {
    const d = new Date(ms);
    const dois = (n: number) => String(n).padStart(2, "0");
    return { dia: dois(d.getDate()), mes: dois(d.getMonth() + 1), hora: `${dois(d.getHours())}h${dois(d.getMinutes())}` };
  };
  const quando = () => {
    const { dia, mes, hora } = partesDaHora(bancada.agora());
    return `${dia}-${mes} ${hora}`;
  };
  const escritoEm = (ms: number) => {
    const { dia, mes, hora } = partesDaHora(ms);
    return `Você escreveu em ${dia}/${mes}, às ${hora}.`;
  };

  if (falha) return <EstadoDaTela estado="erro" titulo="A nota não abriu" texto={falha} />;
  return (
    <div className="notas-texto" data-regiao="texto-da-nota" aria-busy={!pronto}>
      <div ref={casa} className="notas-editor" />
      {comparando && folha.doDisco !== null ? (
        <pre className="notas-do-disco" data-regiao="a-do-disco" tabIndex={0} aria-label="A nota como está no disco">
          {folha.doDisco}
        </pre>
      ) : null}
      {folha.situacao === "conflito" ? (
        <Faixa titulo="Esta nota mudou fora daqui enquanto você escrevia. Qual fica?" texto={comparando ? "Você está vendo a do disco." : "Nada foi gravado por cima. A que não ficar volta pelo Desfazer."}>
          <button type="button" className="secundario" aria-pressed={comparando} onClick={() => setComparando(!comparando)}>
            {comparando ? "Ver a minha" : "Ver a do disco"}
          </button>
          <button type="button" className="secundario" disabled={ocupado} onClick={() => void escolher(async () => bancada.recado("Ficou a nota do disco.", false, caderno.ficarComADoDisco()))}>
            A do disco
          </button>
          <button type="button" className="secundario" disabled={ocupado} onClick={() => void escolher(async () => bancada.recado("Ficou a sua nota.", false, await caderno.ficarComAMinha()))}>
            A minha
          </button>
          <button
            type="button"
            className="primario"
            disabled={ocupado}
            onClick={() =>
              void escolher(async () => {
                const outra = await caderno.guardarAsDuas(quando());
                await notas.reler();
                bancada.recado(`O seu texto está em ${nomeDaNota(outra)}.`, false);
              })
            }
          >
            Guardar as duas
          </button>
        </Faixa>
      ) : folha.situacao === "sumiu" ? (
        <Faixa titulo="Esta nota não está mais onde estava." texto="O texto continua aqui e ainda não está no disco.">
          <button type="button" className="secundario" disabled={ocupado} onClick={() => bancada.recado("Fechei a nota sem gravar.", false, caderno.descartar())}>
            Fechar sem gravar
          </button>
          <button type="button" className="primario" disabled={ocupado} onClick={() => void escolher(() => caderno.gravarDeNovo())}>
            Gravar de novo
          </button>
        </Faixa>
      ) : folha.recuperada !== null ? (
        <Faixa
          titulo={folha.motivo ? `O texto voltou, mas a nota não abriu: ${folha.motivo}.` : "O Tenancy fechou antes de gravar este texto."}
          texto={comparando ? "Você está vendo a do disco." : `${escritoEm(folha.recuperada)} Nada vai à nota até você escolher.`}
        >
          {folha.doDisco !== null ? (
            <button type="button" className="secundario" aria-pressed={comparando} onClick={() => setComparando(!comparando)}>
              {comparando ? "Ver o texto" : "Ver a do disco"}
            </button>
          ) : null}
          <button type="button" className="secundario" disabled={ocupado} onClick={() => bancada.recado("Descartei o texto.", false, caderno.descartar())}>
            Descartar
          </button>
          <button
            type="button"
            className="primario"
            disabled={ocupado || folha.motivo !== null}
            onClick={() =>
              void escolher(async () => {
                const desfazer = await caderno.recuperar();
                bancada.recado("O texto está na nota.", false, desfazer ?? undefined);
              })
            }
          >
            Recuperar
          </button>
        </Faixa>
      ) : folha.situacao === "erro" ? (
        <Faixa titulo={`Não gravei: ${folha.motivo}.`} texto={folha.comCopia ? "O texto está guardado neste computador, e eu tento de novo sozinho." : "O texto continua aqui, mas se perde se o Tenancy fechar. Eu tento de novo sozinho."}>
          <button type="button" className="secundario" onClick={() => void caderno.gravar()}>
            Tentar agora
          </button>
        </Faixa>
      ) : folha.situacao === "so-leitura" ? (
        <Faixa titulo="Esta nota não está em UTF-8: aqui ela só se lê." texto="Gravar daqui trocaria as letras que o app não reconhece." />
      ) : null}
    </div>
  );
}

function Faixa(p: { titulo: string; texto: string; children?: React.ReactNode }) {
  return (
    <div className="faixa-do-pe notas-faixa" data-regiao="faixa-da-nota" role="status">
      <div className="textos">
        <strong title={p.titulo}>{p.titulo}</strong>
        <span className="explica" title={p.texto}>
          {p.texto}
        </span>
      </div>
      {p.children && <div className="notas-escolhas">{p.children}</div>}
    </div>
  );
}
