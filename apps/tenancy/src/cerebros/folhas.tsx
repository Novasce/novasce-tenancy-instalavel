// As três folhas de uma habilidade: ver o que ela diz, instalar noutro cérebro e pedir à IA. As
// duas que fazem algo mostram antes: o arquivo que vai nascer, com o texto, e o pedido inteiro.
import { useEffect, useRef, useState } from "react";
import { comparar, desinstalar, instalar, olharDestino, type Habilidade, type NoDestino } from "@novasce/habilidades";
import type { Motor } from "@novasce/pastas";
import { ROTULO_DO_ESTADO, type Bancada, type SessaoDaBancada } from "../bancada/bancada";
import type { Cerebro } from "../bancada/cerebros";
import { NOME_DA_IA } from "../bancada/modelo";
import { useBancada } from "../casca/usar";
import { contar, motivoDe, useUmaPorVez } from "../pastas/comum";
import { Folha } from "./folha";
import { comTil, doCerebro, noCerebro } from "./ler";
import { pedidoPara, sessoesDoCerebro, usar, type Entregar, type Onde } from "./usar";

export const MOTORES: Motor[] = ["claude", "codex", "agy"];
/** O texto na folha é para ler, não para guardar: acima disto ele se corta, e a folha diz. */
const LETRAS_A_VISTA = 40_000;

/** A habilidade e o cérebro de onde ela veio; null é a que o aplicativo leva. */
export interface Escolhida {
  h: Habilidade;
  de: Cerebro | null;
}

export const nomeDe = (h: Habilidade): string => h.lida.nome ?? h.pasta;
const aVista = (t: string): string => (t.length > LETRAS_A_VISTA ? `${t.slice(0, LETRAS_A_VISTA)}\n\n(o resto do arquivo não aparece aqui)` : t);

export function FolhaDeVer(p: Escolhida & { bancada: Bancada; fechar: () => void }) {
  const { h } = p;
  return (
    <Folha rotulo="O que a habilidade diz" titulo={nomeDe(h)} fechar={p.fechar}>
      <p className="cn-hb-frase">{h.lida.frase || "O arquivo não traz uma frase."}</p>
      <h2>Os passos</h2>
      {h.lida.passos.length ? (
        <ol className="cn-hb-passos" tabIndex={0} aria-label="Os passos">
          {h.lida.passos.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ol>
      ) : (
        <p className="cn-pg-fraco">O arquivo não traz passos numerados.</p>
      )}
      <h2>O arquivo inteiro</h2>
      <pre className="cn-hb-texto" tabIndex={0} aria-label="O arquivo inteiro">
        {h.texto === null ? (h.naoUsa ?? "") : aVista(h.texto)}
      </pre>
      <p className="cn-pg-fraco uma-linha">{p.de ? comTil(`${p.de.raiz}/${h.caminho}`, p.bancada.mao.arquivos.home()) : "Vem com o aplicativo."}</p>
      <div className="cn-hb-pe">
        <button type="button" className="secundario" onClick={p.fechar}>
          Fechar
        </button>
      </div>
    </Folha>
  );
}

const SINAL = { igual: " ", la: "-", aqui: "+", pulo: " " } as const;

function fraseDoDestino(ha: NoDestino | null, onde: string): string {
  if (!ha) return "Olhando a pasta…";
  if (ha.tipo === "livre") return `Vai nascer o arquivo ${onde}`;
  if (ha.tipo === "igual") return "Ela já está lá, igual. Não há o que instalar.";
  if (ha.tipo === "diferente") return "Já existe uma com este nome, e é diferente. Nada se grava por cima.";
  return ha.porque;
}

export function FolhaDeInstalar(p: Escolhida & { bancada: Bancada; cerebros: Cerebro[]; fechar: () => void; mudou: () => void }) {
  const { h, de, bancada } = p;
  const { mao } = bancada;
  const arquivos = mao.arquivos.arquivos();
  const destinos = p.cerebros.filter((c) => c.raiz !== de?.raiz);
  const [raiz, setRaiz] = useState(destinos[0]?.raiz ?? "");
  const [ha, setHa] = useState<NoDestino | null>(null);
  const [sim, setSim] = useState(false);
  const [ocupado, umaPorVez] = useUmaPorVez(bancada);
  const vez = useRef(0);
  const destino = destinos.find((c) => c.raiz === raiz);

  useEffect(() => {
    const minha = ++vez.current;
    setHa(null);
    setSim(false);
    if (destino) void olharDestino(arquivos, destino.raiz, h, mao.sistema).then((r) => vez.current === minha && setHa(r));
    return () => void vez.current++;
  }, [raiz]);

  if (!destino) return null;
  /** O texto de um cérebro passa a ser visto por outras pessoas: só com o sim. O do aplicativo não é de ninguém. */
  const pedeSim = de !== null && !destino.pessoal;
  const caminho = ha ? comTil(`${destino.raiz}/${ha.caminho}`, mao.arquivos.home()) : "";
  const diferenca = ha?.tipo === "diferente" && h.texto !== null ? comparar(ha.texto, h.texto) : null;
  const nome = nomeDe(h);

  const fazer = () =>
    umaPorVez(async () => {
      if (pedeSim && !sim) return;
      const r = await instalar(arquivos, destino.raiz, h, mao.sistema);
      if (!r.instalou) return setHa(r.ha);
      p.fechar();
      p.mudou();
      bancada.recado(`${nome} está ${noCerebro(destino)}. Para pedir à IA, toque em Usar.`, false, async () => {
        const saiu = await desinstalar(arquivos, destino.raiz, r.caminho, h.texto!).catch((e: unknown) => {
          throw new Error(`o arquivo continua lá (${motivoDe(e)})`);
        });
        p.mudou();
        return saiu === "saiu" ? `${nome} saiu ${doCerebro(destino)}.` : saiu === "mudou" ? `${nome} mudou depois de instalada, e ficou ${noCerebro(destino)} como está.` : `${nome} já não estava ${noCerebro(destino)}.`;
      });
    });

  return (
    <Folha rotulo="Instalar a habilidade" titulo={`Instalar ${nome}`} fechar={p.fechar}>
      <label>
        Em qual cérebro
        <select className="campo" aria-label="Em qual cérebro" value={raiz} onChange={(e) => setRaiz(e.target.value)}>
          {destinos.map((c) => (
            <option key={c.raiz} value={c.raiz}>
              {c.nome}
            </option>
          ))}
        </select>
      </label>
      <p className="cn-hb-destino" role="status" data-destino={ha?.tipo}>
        {fraseDoDestino(ha, caminho)}
      </p>
      <h2>{diferenca ? "A diferença" : "O texto que vai"}</h2>
      <div className="cn-hb-texto" tabIndex={0} role="group" aria-label={diferenca ? "A diferença" : "O texto que vai"}>
        {diferenca ? (
          diferenca.soFimDeLinha ? (
            "As linhas são as mesmas. Muda só o jeito de terminar cada uma."
          ) : (
            diferenca.linhas.map((l, i) => (
              <span key={i} data-onde={l.onde}>
                {l.onde === "pulo" ? "(linhas iguais)" : `${SINAL[l.onde]} ${l.texto}`}
              </span>
            ))
          )
        ) : (
          aVista(h.texto ?? "")
        )}
      </div>
      <p className="cn-pg-fraco cn-hb-outros">
        {diferenca ? `Com o sinal -, o que está ${noCerebro(destino)}. Com +, o que está nesta.${diferenca.cortou ? " Há mais diferença do que cabe aqui." : ""}` : h.outros ? `Vai só o SKILL.md. ${h.outros === 1 ? "Outro item da pasta dela fica" : `Outros ${h.outros} itens da pasta dela ficam`} onde ${h.outros === 1 ? "está" : "estão"}.` : ""}
      </p>
      <div className="cn-hb-sim">
        {pedeSim ? (
          <label>
            <input type="checkbox" checked={sim} onChange={(e) => setSim(e.target.checked)} />
            <span>
              Este texto sai {de.pessoal ? "do seu Pessoal" : `de ${de.nome}`}, e quem participa de {destino.nome} passa a poder ler. Pode ir.
            </span>
          </label>
        ) : (
          <p className="cn-pg-fraco">{destino.pessoal ? "Fica no seu Pessoal." : `Quem participa de ${destino.nome} também vai ver esta habilidade.`}</p>
        )}
      </div>
      <div className="cn-hb-pe">
        <button type="button" className="secundario" onClick={p.fechar}>
          Cancelar
        </button>
        <button type="button" className="primario" disabled={ocupado || ha?.tipo !== "livre" || (pedeSim && !sim)} onClick={() => void fazer()}>
          Instalar
        </button>
      </div>
    </Folha>
  );
}

const LETRAS_A_MAIS = 20_000;

export function FolhaDeUsar(p: { h: Habilidade; de: Cerebro; bancada: Bancada; entregar: Entregar; irParaSessao: (id: string) => void; fechar: () => void }) {
  const { h, de, bancada } = p;
  useBancada(bancada);
  const [sessoes, setSessoes] = useState<SessaoDaBancada[] | null>(null);
  const [onde, setOnde] = useState<Onde | null>(null);
  const [mais, setMais] = useState("");
  const [pedido, setPedido] = useState("");
  const [ocupado, umaPorVez] = useUmaPorVez(bancada);
  const abertas = bancada.abertas().map((s) => `${s.id}${s.terminal ? "" : "?"}`).join();
  useEffect(() => {
    let vivo = true;
    void sessoesDoCerebro(bancada, de).then((l) => {
      if (!vivo) return;
      setSessoes(l);
      // A escolha da pessoa fica; a sessão que fechou sai, e a mais nova entra no lugar.
      setOnde((o) => (o && ("nova" in o || l.some((s) => s.id === o.sessao)) ? o : l[0] ? { sessao: l[0].id } : { nova: "claude" }));
    });
    return () => {
      vivo = false;
    };
  }, [abertas]);
  const chave = JSON.stringify(onde);
  useEffect(() => {
    let vivo = true;
    if (onde) void pedidoPara(bancada, h, de, onde, mais).then((t) => vivo && setPedido(t));
    return () => {
      vivo = false;
    };
  }, [chave, mais]);
  const opcao = (o: Onde, rotulo: string, detalhe: string) => {
    const sim = JSON.stringify(o) === chave;
    return (
      <button key={JSON.stringify(o)} type="button" role="radio" aria-checked={sim} aria-label={rotulo} className={sim ? "cn-hb-onde ativo" : "cn-hb-onde"} onClick={() => setOnde(o)}>
        <span className="uma-linha">{rotulo}</span>
        <span className="cn-pg-fraco">{detalhe}</span>
      </button>
    );
  };
  return (
    <Folha rotulo="Usar a habilidade" titulo={`Usar ${nomeDe(h)}`} fechar={p.fechar}>
      <h2>Em qual sessão</h2>
      <div className="cn-hb-ondes" role="radiogroup" aria-label="Em qual sessão">
        {(sessoes ?? []).map((s) => opcao({ sessao: s.id }, s.nome, `${NOME_DA_IA[s.programa as Motor]}, ${ROTULO_DO_ESTADO[s.estado]}`))}
        {MOTORES.map((m) => opcao({ nova: m }, `Uma sessão nova com o ${NOME_DA_IA[m]}`, noCerebro(de)))}
      </div>
      <label>
        O que mais dizer, se quiser
        <textarea className="campo" aria-label="O que mais dizer" maxLength={LETRAS_A_MAIS} value={mais} onChange={(e) => setMais(e.target.value)} />
      </label>
      <h2>O pedido que vai</h2>
      <p className="cn-hb-pedido" tabIndex={0} data-pedido>
        {pedido}
      </p>
      <p className="cn-pg-fraco">A IA vai seguir o que o arquivo diz. O pedido conta onde ele está, e por isso vale também numa sessão que já estava aberta. Chamar a habilidade pelo nome, lá dentro, depende de cada ferramenta e pode pedir uma sessão nova.</p>
      <div className="cn-hb-pe">
        <button type="button" className="secundario" onClick={p.fechar}>
          Cancelar
        </button>
        <button
          type="button"
          className="primario"
          disabled={ocupado || !onde || !pedido}
          onClick={() =>
            // O botão espera a sessão existir, e não a IA aceitar o pedido.
            void umaPorVez(() => new Promise<void>((foi, falhou) => void usar(bancada, p.entregar, h, de, onde!, mais, (id) => (foi(), p.fechar(), p.irParaSessao(id))).then(foi, falhou)))
          }
        >
          Mandar o pedido
        </button>
      </div>
    </Folha>
  );
}

export const quantasNotas = (n: number, aoMenos: boolean): string => `${aoMenos ? "Pelo menos " : ""}${n.toLocaleString("pt-BR")} ${n === 1 ? "nota" : "notas"}`;
export const quantosPassos = (n: number): string => (n ? contar(n, "passo", "passos") : "Sem passos numerados");
