// Responder com um toque, só na cara nova do Agora: os botões de um item e a frase de cada passo.
// O que muda, muda dentro do lugar guardado: nem a linha nem os textos andam.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { chaveDe, type Andamento, type ItemDoAgora, type Respostas } from "@novasce/agora";

/** Os passos de todas as respostas; redesenha a cada um. */
export const useRespostas = (r: Respostas): ReadonlyMap<string, Andamento> => useSyncExternalStore(r.ouvir, r.ver);

const chaveDoItem = (i: ItemDoAgora): string | null => (i.respostas.length ? chaveDe(i.respostas[0].resposta) : null);

/** O passo em que está a resposta deste item, ou null. */
export function andamentoDe(i: ItemDoAgora, todos: ReadonlyMap<string, Andamento>): Andamento | null {
  const chave = chaveDoItem(i);
  return chave === null ? null : (todos.get(chave) ?? null);
}

/** A linha de baixo do item: o apoio dele ou, com uma resposta no caminho, o que acontece com ela. */
export function Apoio(p: { item: ItemDoAgora; andamento: Andamento | null; classe: string }) {
  const { andamento: a } = p;
  const texto = a?.texto ?? p.item.apoio;
  return (
    <span className={`${p.classe}${a?.fase === "nao" || a?.fase === "duvida" ? " alerta-texto" : ""}`} title={texto} {...(p.item.respostas.length ? { role: "status" } : {})}>
      {texto}
    </span>
  );
}

/** Quem apertou um botão pelo teclado segue no mesmo lugar: o botão que apertou acabou de sair. A página não rola por isso. */
export function useFocoNoLugar(passo: string | null, segura: boolean) {
  const lugar = useRef<HTMLSpanElement>(null);
  const foi = useRef(false);
  useEffect(() => {
    if (!foi.current || segura) return;
    foi.current = false;
    lugar.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }, [passo, segura]);
  return { lugar, clicou: () => void (foi.current = true) };
}

/** Os botões de quem se responde daqui: as respostas e o que abre no Tenancy web; no caminho, Desfazer ou Ler de novo. */
export function Botoes(p: { item: ItemDoAgora; andamento: Andamento | null; respostas: Respostas; impedeResponder: string | null; impedeAbrir: string | null; abrir: () => void }) {
  const { item: i, andamento: a } = p;
  const fase = a?.fase ?? null;
  const { lugar, clicou } = useFocoNoLugar(fase, fase === "indo");
  const chave = chaveDoItem(i)!;
  const botao = (rotulo: string, nome: string, fazer: () => void, impede: string | null = null) => (
    <button
      key={rotulo}
      type="button"
      className="secundario"
      aria-label={`${nome}: ${i.titulo}`}
      disabled={impede !== null}
      title={impede ?? undefined}
      onClick={() => {
        clicou();
        fazer();
      }}
    >
      {rotulo}
    </button>
  );
  return (
    <span ref={lugar} className="agora-respostas" data-fase={fase ?? "livre"}>
      {a && a.fase !== "nao"
        ? a.fase === "duvida"
          ? botao("Ler de novo", "Ler de novo", () => void p.respostas.lerDeNovo(chave))
          : botao("Desfazer", "Desfazer", () => p.respostas.desfazer(chave), a.fase === "indo" ? "A resposta já está saindo." : null)
        : [
            ...i.respostas.map((o) => botao(o.rotulo, o.rotulo, () => p.respostas.responder(o), p.impedeResponder)),
            // A enquete que cabe na linha já está inteira nela.
            ...(i.tipo === "enquete" ? [] : [botao("Abrir", i.verbo, p.abrir, p.impedeAbrir)]),
          ]}
    </span>
  );
}
