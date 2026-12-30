// A folha por cima da página que pede um nome, uma pasta ou os dois: nota nova, renomear e mover.
import { dobrar, nomeDaNota, pastaDaNota } from "@novasce/notas";
import { useEffect, useRef, useState } from "react";
import { fraseDoErro } from "@novasce/notas";
import type { Notas } from "./estado";

export type PedidoDeLugar =
  | { tipo: "nova"; raiz: string; nome: string; pasta: string }
  | { tipo: "renomear" | "mover"; raiz: string; caminho: string };

const TITULO = { nova: "Nova nota", renomear: "Renomear a nota", mover: "Mover a nota" };
const FAZER = { nova: "Criar", renomear: "Renomear", mover: "Mover" };

export function FolhaDoLugar(p: { notas: Notas; pedido: PedidoDeLugar; fechar: () => void }) {
  const { notas, pedido } = p;
  const [raiz, setRaiz] = useState(pedido.raiz);
  const [nome, setNome] = useState(pedido.tipo === "nova" ? pedido.nome : nomeDaNota(pedido.caminho));
  const [pasta, setPasta] = useState(pedido.tipo === "nova" ? pedido.pasta : pastaDaNota(pedido.caminho));
  // A lista mostra tudo até a pessoa escrever: abrir com a pasta de agora não pode esconder as outras.
  const [filtro, setFiltro] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const folha = useRef<HTMLFormElement>(null);
  const comNome = pedido.tipo !== "mover";
  const comPasta = pedido.tipo !== "renomear";

  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    const campo = folha.current?.querySelector<HTMLInputElement>("input");
    campo?.focus({ preventScroll: true });
    campo?.select();
    return () => antes?.focus?.({ preventScroll: true });
  }, []);

  const pastas = comPasta ? ["", ...(notas.do(raiz)?.lista.pastas ?? [])].filter((x) => dobrar(x).includes(dobrar(filtro.trim()))) : [];
  const existe = pasta.trim() === "" || (notas.do(raiz)?.lista.pastas ?? []).some((x) => dobrar(x) === dobrar(pasta.trim().replace(/^\/+|\/+$/g, "")));

  const fazer = async () => {
    if (ocupado) return;
    setErro("");
    if (pedido.tipo === "nova") {
      const recusa = notas.criar(raiz, nome, pasta);
      return recusa ? setErro(recusa) : p.fechar();
    }
    setOcupado(true);
    try {
      const { bancada } = notas;
      const m = await notas.mudar(pedido.tipo === "renomear" ? { nome } : { pasta });
      const links = m.acertadas === 0 ? "" : m.acertadas === 1 ? " 1 nota que aponta para ela foi acertada." : ` ${m.acertadas} notas que apontam para ela foram acertadas.`;
      const ficaram = m.ficaram.length === 0 ? "" : ` Ficou com o link antigo: ${m.ficaram.slice(0, 3).map(nomeDaNota).join(", ")}${m.ficaram.length > 3 ? ` e mais ${m.ficaram.length - 3}` : ""}.`;
      bancada.recado(`${pedido.tipo === "renomear" ? `A nota agora se chama ${nomeDaNota(m.mudanca.para)}.` : `A nota foi para ${notas.lugar(raiz, m.mudanca.para)}.`}${links}${ficaram}`, false, async () => {
        const restou = await notas.caderno.desfazerMudanca(m.mudanca);
        await notas.reler();
        return restou.length ? `A nota voltou. Não mexi no que mudou depois: ${restou.slice(0, 3).map(nomeDaNota).join(", ")}.` : "A nota voltou ao que era.";
      });
      p.fechar();
    } catch (e) {
      const frase = fraseDoErro(e, notas.bancada.mao.sistema);
      setErro(`${frase.charAt(0).toUpperCase()}${frase.slice(1)}${/[.!?]$/.test(frase) ? "" : "."}`);
      setOcupado(false);
    }
  };

  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      return ocupado ? undefined : p.fechar();
    }
    if (e.key !== "Tab") return;
    const alvos = Array.from(folha.current?.querySelectorAll<HTMLElement>("input, select, button:not(:disabled)") ?? []);
    const ponta = e.shiftKey ? alvos[0] : alvos.at(-1);
    if (document.activeElement !== ponta) return;
    e.preventDefault();
    (e.shiftKey ? alvos.at(-1) : alvos[0])?.focus();
  };

  return (
    <div className="sobre-a-pagina" data-regiao="folha-do-lugar" onKeyDown={teclas}>
      <form
        ref={folha}
        className="folha folha-do-lugar"
        role="dialog"
        aria-modal="true"
        aria-label={TITULO[pedido.tipo]}
        onSubmit={(e) => {
          e.preventDefault();
          void fazer();
        }}
      >
        <h1>{TITULO[pedido.tipo]}</h1>
        {pedido.tipo === "nova" && notas.espacos.length > 1 ? (
          <label className="notas-campo">
            <span className="explica">Espaço</span>
            <select
              className="campo"
              value={raiz}
              onChange={(e) => {
                setRaiz(e.target.value);
                setPasta("");
                setFiltro("");
              }}
            >
              {notas.espacos.map((e) => (
                <option key={e.raiz} value={e.raiz}>
                  {e.nome}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {comNome ? (
          <label className="notas-campo">
            <span className="explica">Nome</span>
            <input className="campo" value={nome} maxLength={200} onChange={(e) => setNome(e.target.value)} />
          </label>
        ) : (
          <p className="explica uma-linha" title={nome}>
            {nome}
          </p>
        )}
        {comPasta ? (
          <>
            <label className="notas-campo">
              <span className="explica">Pasta</span>
              <input
                className="campo"
                value={pasta}
                placeholder="Sem pasta, na raiz"
                onChange={(e) => {
                  setPasta(e.target.value);
                  setFiltro(e.target.value);
                }}
              />
            </label>
            <div className="notas-pastas" data-regiao="pastas" role="group" aria-label="Pastas">
              {pastas.slice(0, 200).map((x) => (
                <button
                  key={x}
                  type="button"
                  aria-pressed={x === pasta}
                  className="notas-pasta"
                  title={x || "Sem pasta, na raiz"}
                  onClick={() => {
                    setPasta(x);
                    setFiltro("");
                  }}
                >
                  {x || "Sem pasta, na raiz"}
                </button>
              ))}
            </div>
            <p className="linha-reservada">{existe ? "" : "Esta pasta ainda não existe: ela nasce com a nota."}</p>
          </>
        ) : (
          <p className="explica">As notas que apontam para esta têm o link acertado.</p>
        )}
        <p className="recado-reservado alerta-texto" role="alert">
          {erro}
        </p>
        <div className="botoes fim">
          <button type="button" className="secundario" disabled={ocupado} onClick={p.fechar}>
            Cancelar
          </button>
          <button type="submit" className="primario" disabled={ocupado}>
            {FAZER[pedido.tipo]}
          </button>
        </div>
      </form>
    </div>
  );
}
