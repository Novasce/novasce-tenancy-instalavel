// A lateral, igual à do Mac (228 px, até a pessoa arrastar a borda): espaço, navegação, as sessões (só com o
// modo avançado), a conta e Ajustes. Nenhum item de fatia futura aparece.
import type { Bancada } from "../bancada/bancada";
import { useBancada } from "./usar";

export type Pagina = "agora" | "quadro" | "mensagens" | "agentes" | "conta" | "bancada" | "notas" | "ajustes" | "novidades" | "para-continuar" | "envios" | "fora-da-main" | "relatorio" | "nova-sessao" | "o-que-a-ia-fez" | "rotinas";

export const LARGURA_DA_LATERAL = 228;

export function Lateral(p: {
  pagina: Pagina;
  ir: (pagina: Pagina) => void;
  modoAvancado: boolean;
  bancada: Bancada;
  espaco: string;
  conta: string;
  sessoes?: React.ReactNode;
  foraDaMain?: number;
  largura?: number;
}) {
  useBancada(p.bancada);
  // As Novidades abrem de dentro dos Ajustes: o item da lateral é o mesmo.
  const aqui = (pagina: Pagina) => (p.pagina === "novidades" ? "ajustes" : p.pagina) === pagina;
  const item = (pagina: Pagina, rotulo: string, contador?: { n: number; regiao: string }) => (
    <button
      type="button"
      className={aqui(pagina) ? "nav ativo" : "nav"}
      aria-current={aqui(pagina) ? "page" : undefined}
      aria-label={contador ? rotulo : undefined}
      onClick={() => p.ir(pagina)}
    >
      {contador ? <span className="nav-rotulo">{rotulo}</span> : rotulo}
      {contador ? (
        <span className={contador.n > 0 ? "contador ambar" : "contador"} data-regiao={contador.regiao}>
          {contador.n}
        </span>
      ) : null}
    </button>
  );
  return (
    <aside className="lateral" data-regiao="lateral" data-largura={p.largura ?? LARGURA_DA_LATERAL}>
      <div className="espaco" title="Espaço">
        <span className="espaco-nome">{p.espaco}</span>
      </div>
      <nav className="navegacao" data-regiao="navegacao" aria-label="Navegação">
        {item("agora", "Agora")}
        {item("quadro", "Quadro")}
        {item("mensagens", "Mensagens")}
        {item("notas", "Notas")}
        {item("agentes", "Agentes")}
        {p.modoAvancado ? item("bancada", "Sessões") : null}
        {item("ajustes", "Ajustes")}
      </nav>
      {p.modoAvancado ? (
        <section className="sessoes" data-regiao="sessoes" aria-label="Sessões abertas">
          <h2 className="titulo-de-bloco">SESSÕES</h2>
          {item("para-continuar", "Para continuar")}
          {item("envios", "Envios")}
          {item("fora-da-main", "Trabalho fora da main", { n: p.foraDaMain ?? 0, regiao: "contador-fora-da-main" })}
          {item("relatorio", "Relatório")}
          <div className="lista-de-sessoes">{p.sessoes}</div>
          <button type="button" className="nova-sessao" onClick={() => p.ir("nova-sessao")}>
            Nova sessão
          </button>
        </section>
      ) : (
        <div className="sessoes-vazio" />
      )}
      <footer className="pe-da-lateral">
        <button type="button" className={p.pagina === "conta" ? "conta ativo" : "conta"} aria-current={p.pagina === "conta" ? "page" : undefined} title="Conta" onClick={() => p.ir("conta")}>
          {p.conta}
        </button>
      </footer>
    </aside>
  );
}
