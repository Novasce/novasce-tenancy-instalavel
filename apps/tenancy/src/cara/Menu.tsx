// O menu da cara nova: as mesmas páginas da lateral de hoje, na ordem do desenho.
// O que o desenho mostra e o app ainda não tem não aparece, nem apagado.
import { useSyncExternalStore } from "react";
import type { LeituraDoAgora } from "@novasce/agora";
import type { EstadoDaConta } from "@novasce/tenancy";
import icone from "../../src-tauri/icons/128x128.png";
import type { Bancada } from "../bancada/bancada";
import { oQueEspera } from "../agora/daqui";
import type { Telas } from "../bancada/telas";
import type { Pagina } from "../casca/Lateral";
import { useBancada } from "../casca/usar";
import { Icone, type NomeDoIcone } from "./icones";
import "./molde.css";
import "./janela.css";
import "./sessao.css";

export const NOME_DA_PAGINA: Record<Pagina, string> = {
  agora: "Agora",
  quadro: "Quadro",
  mensagens: "Mensagens",
  agentes: "Agentes",
  conta: "Conta",
  bancada: "Sessões",
  notas: "Notas",
  ajustes: "Ajustes",
  novidades: "Novidades",
  "para-continuar": "Para continuar",
  envios: "Envios",
  "fora-da-main": "Trabalho fora da main",
  relatorio: "Relatório",
  "nova-sessao": "Nova sessão",
  "o-que-a-ia-fez": "O que a IA fez",
  rotinas: "Rotinas",
  maquinas: "Máquinas",
};

export function Menu(p: { pagina: Pagina; ir: (pagina: Pagina) => void; modoAvancado: boolean; bancada: Bancada; conta: string; foraDaMain: number; sessoes: React.ReactNode; leitura: LeituraDoAgora; daConta: EstadoDaConta; telas: Telas }) {
  useBancada(p.bancada);
  const lido = useSyncExternalStore(p.leitura.ouvir, p.leitura.ver);
  const { itens, inteiro } = oQueEspera({ lido, conta: p.daConta, bancada: p.bancada, telas: p.telas, comSessoes: p.modoAvancado });
  const esperam = itens.length;
  // As Novidades abrem de dentro dos Ajustes: o item do menu é o mesmo.
  const aberta = p.pagina === "novidades" ? "ajustes" : p.pagina;
  const item = (pagina: Pagina, icone: NomeDoIcone, numero?: { n: number; regiao: string; aoMenos?: boolean }) => (
    <button type="button" className={pagina === "nova-sessao" ? "cn-item cn-nova" : "cn-item"} aria-current={aberta === pagina ? "page" : undefined} aria-label={NOME_DA_PAGINA[pagina]} onClick={() => p.ir(pagina)}>
      <Icone nome={icone} />
      <span>{NOME_DA_PAGINA[pagina]}</span>
      {numero ? (
        <span className="cn-numero" data-regiao={numero.regiao} title={numero.n && numero.aoMenos ? `Pelo menos ${numero.n}: a leitura da empresa ainda não veio inteira.` : undefined}>
          {numero.n ? `${numero.n}${numero.aoMenos ? "+" : ""}` : ""}
        </span>
      ) : null}
    </button>
  );
  return (
    <aside className="cn-menu cara" data-regiao="lateral">
      <div className="cn-marca">
        <img src={icone} alt="" />
        <span>Tenancy</span>
      </div>
      {p.modoAvancado ? item("nova-sessao", "mais") : <div />}
      <nav data-regiao="navegacao" aria-label="Navegação">
        {item("agora", "agora", { n: esperam, regiao: "contador-agora", aoMenos: !inteiro })}
        {item("quadro", "quadro")}
        {item("notas", "notas")}
        {item("mensagens", "mensagens")}
        {item("agentes", "agentes")}
        {p.modoAvancado ? item("bancada", "sessoes") : null}
      </nav>
      {p.modoAvancado ? (
        <section className="cn-sessoes" data-regiao="sessoes" aria-label="Sessões abertas">
          <h2>Sessões</h2>
          <div>
            {item("para-continuar", "continuar")}
            {item("envios", "envios")}
            {item("fora-da-main", "fora", { n: p.foraDaMain, regiao: "contador-fora-da-main" })}
            {item("relatorio", "relatorio")}
            {item("o-que-a-ia-fez", "feitos")}
            {item("rotinas", "rotinas")}
          </div>
          <div className="cn-lista">{p.sessoes}</div>
        </section>
      ) : (
        <div />
      )}
      <footer className="cn-pe">
        {p.modoAvancado ? item("maquinas", "maquinas") : null}
        {item("ajustes", "ajustes")}
        <button type="button" className="cn-conta" aria-current={p.pagina === "conta" ? "page" : undefined} title="Conta" onClick={() => p.ir("conta")}>
          {p.conta}
        </button>
      </footer>
    </aside>
  );
}
