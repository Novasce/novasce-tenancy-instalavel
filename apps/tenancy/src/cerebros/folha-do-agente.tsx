// Usar um agente em outro cliente: o que vai, o que fica, e o texto inteiro com cada dado do
// primeiro marcado. A pessoa troca ou tira um por um; com algo marcado, o botão não leva.
import { useEffect, useMemo, useRef, useState } from "react";
import { conferir, NOME_DO_DADO, olharDestino, oQueVai, trocarDado, type Achado, type NoDestino, type NomesDoCerebro } from "@novasce/habilidades";
import { diasPorExtenso, horaCurta, type Rotina } from "@novasce/rotinas";
import type { Bancada } from "../bancada/bancada";
import type { Cerebro } from "../bancada/cerebros";
import { contar, motivoDe, useUmaPorVez } from "../pastas/comum";
import type { Rotinas } from "../rotinas/estado";
import { desfazerLevado, doPrimeiro, lerNomes, levar, type Agente } from "./agentes";
import { Folha } from "./folha";
import { nomeDe } from "./folhas";
import { comTil, doCerebro, noCerebro } from "./ler";

/** Linhas de achado de uma vez: resolvidas estas, as outras aparecem. */
const LINHAS_A_VISTA = 60;
const EM_VOLTA = 28;

/** "Toda segunda, às 8h". */
export const quandoDe = (r: Pick<Rotina, "dias" | "hora">): string => `${diasPorExtenso(r.dias)}, ${r.hora ? `às ${horaCurta(r.hora)}` : "sem hora"}`;
const umaLinha = (t: string): string => t.replace(/\s+/g, " ");
/** A letra que não aparece se mostra pelo número dela. */
const aVista = (a: Achado): string => (a.tipo === "escondida" ? [...a.texto].map((c) => `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`).join(" ") : umaLinha(a.texto));

function comMarcas(texto: string, achados: Achado[]): React.ReactNode[] {
  const partes: React.ReactNode[] = [];
  let fim = 0;
  achados.forEach((a, i) => {
    partes.push(texto.slice(fim, a.inicio), <mark key={i}>{a.tipo === "escondida" ? aVista(a) : a.texto}</mark>);
    fim = a.fim;
  });
  return [...partes, texto.slice(fim)];
}

function LinhaDoAchado(p: { a: Achado; texto: string; trocar: (por: string) => void }) {
  const { a, texto } = p;
  const [por, setPor] = useState("");
  const nome = aVista(a);
  return (
    <li className="cn-ag-achado" data-achado={a.tipo}>
      <span className="cn-pg-fraco uma-linha">{NOME_DO_DADO[a.tipo]}</span>
      <span className="uma-linha" title={umaLinha(texto.slice(Math.max(0, a.inicio - 120), a.fim + 120))}>
        {umaLinha(texto.slice(Math.max(0, a.inicio - EM_VOLTA), a.inicio)).trimStart()}
        <mark>{nome}</mark>
        {umaLinha(texto.slice(a.fim, a.fim + EM_VOLTA))}
      </span>
      <input className="campo" aria-label={`Pôr no lugar de ${nome}`} placeholder="Pôr no lugar" value={por} onChange={(e) => setPor(e.target.value)} onKeyDown={(e) => e.key === "Enter" && por.trim() && p.trocar(por.trim())} />
      <button type="button" className="secundario" aria-label={`Trocar: ${nome}`} disabled={!por.trim()} onClick={() => p.trocar(por.trim())}>
        Trocar
      </button>
      <button type="button" className="secundario" aria-label={`Tirar: ${nome}`} onClick={() => p.trocar("")}>
        Tirar
      </button>
    </li>
  );
}

export function FolhaDoAgente(p: { agente: Agente; cerebros: Cerebro[]; bancada: Bancada; rotinas: Rotinas; fechar: () => void; mudou: () => void }) {
  const { agente, bancada, rotinas } = p;
  const { h, de } = agente;
  const { mao } = bancada;
  const arquivos = mao.arquivos.arquivos();
  const destinos = p.cerebros.filter((c) => c.raiz !== de.raiz);
  const [raiz, setRaiz] = useState(destinos[0]?.raiz ?? "");
  const [pasta, setPasta] = useState(h.pasta);
  const [texto, setTexto] = useState(h.texto ?? "");
  const [outros, setOutros] = useState("");
  const [lidos, setLidos] = useState<NomesDoCerebro | { falhou: string } | null>(null);
  const [ha, setHa] = useState<NoDestino | null>(null);
  const [sim, setSim] = useState(false);
  const [ocupado, umaPorVez] = useUmaPorVez(bancada);
  const lista = useRef<HTMLUListElement>(null);
  const destino = destinos.find((c) => c.raiz === raiz);
  const nomes = lidos && "nomes" in lidos ? lidos.nomes : null;

  useEffect(() => {
    let vivo = true;
    void lerNomes(bancada, agente).then(
      (r) => vivo && setLidos(r),
      (e: unknown) => vivo && setLidos({ falhou: motivoDe(e) }),
    );
    return () => {
      vivo = false;
    };
  }, []);
  useEffect(() => {
    let vivo = true;
    setHa(null);
    if (destino && pasta.trim()) void olharDestino(arquivos, destino.raiz, { pasta, texto }, mao.sistema).then((r) => vivo && setHa(r));
    return () => {
      vivo = false;
    };
  }, [raiz, pasta, texto]);
  // O sim vale para o que estava à vista: mudou qualquer coisa, a pessoa lê e diz de novo.
  useEffect(() => setSim(false), [raiz, pasta, texto, outros]);

  const vai = { ...oQueVai(h, agente.rotinas), pasta, texto };
  const primeiro = destino ? doPrimeiro(bancada, agente, destino, nomes ?? [], outros) : null;
  const c = useMemo(() => (primeiro ? conferir(vai, primeiro) : null), [raiz, pasta, texto, outros, nomes]);
  if (!destino || !primeiro || !c) return null;

  const nome = nomeDe(h);
  const marcados = c.noNome.length + c.noTexto.length;
  const naoOlhou = lidos && "falhou" in lidos ? `Não deu para ler os nomes dos arquivos ${doCerebro(de)} (${lidos.falhou}), e por isso o agente não vai.` : lidos && !lidos.inteiro ? `Nem todas as pastas ${doCerebro(de)} abriram, ou são pastas demais. Sem olhar todos os nomes, o agente não vai.` : null;
  const estado = !lidos
    ? "Procurando o que é do primeiro cliente…"
    : naoOlhou ??
      (c.noNome.length
        ? `O nome do agente traz algo do primeiro cliente: ${c.noNome.map((a) => aVista(a)).join(", ")}. Escreva outro.`
        : !pasta.trim()
          ? "Escreva um nome para o agente."
          : !ha
            ? "Olhando a pasta…"
            : ha.tipo === "livre"
              ? `Vai nascer o arquivo ${comTil(`${destino.raiz}/${ha.caminho}`, mao.arquivos.home())}`
              : ha.tipo === "ocupado"
                ? ha.porque
                : "Já existe um com este nome lá. Nada se grava por cima: escreva outro nome.");
  const pronto = nomes !== null && naoOlhou === null && c.limpo && ha?.tipo === "livre";
  const trocar = (a: Achado, por: string) => {
    setTexto((t) => (t.slice(a.inicio, a.fim) === a.texto ? trocarDado(t, a, por) : t));
    // A linha some: o foco fica na lista, e o teclado segue na folha.
    lista.current?.focus({ preventScroll: true });
  };
  const fazer = () =>
    umaPorVez(async () => {
      if (!pronto || !sim) return;
      const r = await levar(bancada, rotinas, destino, vai, primeiro);
      if ("marcado" in r) return;
      if ("ha" in r) return setHa(r.ha);
      p.fechar();
      p.mudou();
      bancada.recado(`${pasta} já existe ${noCerebro(destino)}. Começa vazio, e espera você ligar.`, false, async () => {
        const saiu = await desfazerLevado(bancada, rotinas, r).catch((e: unknown) => {
          throw new Error(`o agente continua lá (${motivoDe(e)})`);
        });
        p.mudou();
        return saiu === "saiu" ? `${pasta} saiu ${doCerebro(destino)}.` : `Alguém já mexeu em ${pasta}, e ele ficou ${noCerebro(destino)} como está.`;
      });
    });
  const vezes = new Map<string, number>();
  const chaveDe = (a: Achado) => {
    const k = `${a.tipo}:${a.texto}`;
    vezes.set(k, (vezes.get(k) ?? 0) + 1);
    return `${k}:${vezes.get(k)}`;
  };

  return (
    <Folha rotulo="Usar em outro cliente" titulo={`Usar ${nome} em outro cliente`} fechar={p.fechar} larga>
      <div className="cn-ag-colunas">
        <section aria-label="Vai junto">
          <h2>Vai junto</h2>
          <ul>
            <li>As instruções{h.lida.passos.length ? ` e ${h.lida.passos.length === 1 ? "o passo" : `os ${h.lida.passos.length} passos`}` : ""}, com o jeito de escrever</li>
            {vai.horarios.map((x, i) => (
              <li key={i}>{quandoDe(x)}, desligado</li>
            ))}
          </ul>
        </section>
        <section aria-label={`Fica ${noCerebro(de)}`}>
          <h2>Fica {noCerebro(de)}</h2>
          <ul>
            <li>As notas, os arquivos e as conversas</li>
            <li>O que a rotina já fez, e o que ela pedia a mais</li>
            {h.outros ? <li>{contar(h.outros, "outro item", "outros itens")} da pasta do agente</li> : null}
          </ul>
        </section>
      </div>
      <div className="cn-ag-campos">
        <label>
          Para qual cliente
          <select className="campo" aria-label="Para qual cliente" value={raiz} onChange={(e) => setRaiz(e.target.value)}>
            {destinos.map((x) => (
              <option key={x.raiz} value={x.raiz}>
                {x.nome}
              </option>
            ))}
          </select>
        </label>
        <label>
          O nome do agente lá
          <input className="campo" aria-label="O nome do agente lá" maxLength={120} value={pasta} onChange={(e) => setPasta(e.target.value)} />
        </label>
        <label>
          Procurar também
          <input className="campo" aria-label="Procurar também" placeholder="O cliente, pessoas, com vírgula" value={outros} onChange={(e) => setOutros(e.target.value)} />
        </label>
      </div>
      <p className="cn-hb-destino" role="status" data-destino-do-agente={ha?.tipo} data-olhou={lidos ? "" : undefined}>
        {estado}
      </p>
      <h2 data-marcados={marcados}>{c.noTexto.length ? `${contar(c.noTexto.length, "trecho marcado", "trechos marcados")}: troque ou tire um por um` : "Nenhum trecho marcado"}</h2>
      <ul ref={lista} className="cn-ag-achados" tabIndex={0} aria-label="O que está marcado">
        {c.noTexto.slice(0, LINHAS_A_VISTA).map((a) => (
          <LinhaDoAchado key={chaveDe(a)} a={a} texto={texto} trocar={(por) => trocar(a, por)} />
        ))}
        {c.noTexto.length > LINHAS_A_VISTA ? <li className="cn-pg-fraco">Há mais {c.noTexto.length - LINHAS_A_VISTA}, que aparecem quando estes saírem.</li> : null}
      </ul>
      <h2>O texto inteiro que vai</h2>
      <pre className="cn-hb-texto cn-ag-texto" tabIndex={0} aria-label="O texto inteiro que vai">
        {comMarcas(texto, c.noTexto)}
      </pre>
      <p className="cn-pg-fraco">O Tenancy procura nomes, contatos, endereços, documentos, valores e arquivos pela forma. Ele não lê o sentido: uma história do cliente, ou um nome que não está em arquivo nenhum, passa. Leia o texto antes do sim, e confira no contrato de quem é este agente, porque o Tenancy não tem essa leitura.</p>
      <div className="cn-hb-sim">
        <label>
          <input type="checkbox" checked={sim} disabled={!pronto} onChange={(e) => setSim(e.target.checked)} />
          <span>
            Li o texto inteiro, e nada nele é do primeiro cliente.{destino.pessoal ? "" : ` Quem participa de ${destino.nome} vai poder ler.`}
          </span>
        </label>
      </div>
      <div className="cn-hb-pe">
        <button type="button" className="secundario" onClick={p.fechar}>
          Cancelar
        </button>
        <button type="button" className="primario" disabled={ocupado || !pronto || !sim} onClick={() => void fazer()}>
          Criar para este cliente
        </button>
      </div>
    </Folha>
  );
}
