// Os grupos de sessões nos Ajustes: a lista de `_meta/grupos.md`, o nome, a cor e
// juntar, com Desfazer. Quem ainda não tem a lista lê o texto antes, e só o sim
// da pessoa cria o arquivo.
import { corDoGrupo, correcoesDoGrupo, mudarCor, regrasDoGrupo, SEM_GRUPO, avisosDosGrupos, type Grupo } from "@novasce/pastas";
import { useEffect, useState } from "react";
import { Aro, CORES_DO_GRUPO, corVale } from "../bancada/Aro";
import type { Grupos } from "../bancada/grupos";
import { useMudancas } from "./usar";

function quantos(n: number, um: string, varios: string): string | null {
  return n ? (n === 1 ? `1 ${um}` : `${n} ${varios}`) : null;
}

function resumo(g: Grupo): string {
  const partes = [quantos(regrasDoGrupo(g).length, "regra", "regras"), quantos(correcoesDoGrupo(g).length, "correção", "correções")];
  return partes.filter(Boolean).join(", ") || "sem regra";
}

function Editor({ grupos, grupo, virou }: { grupos: Grupos; grupo: Grupo; virou: (nome: string) => void }) {
  const cor = corDoGrupo(grupo) ?? "";
  const [nome, setNome] = useState(grupo.nome);
  const [destino, setDestino] = useState("");
  const daCasa = CORES_DO_GRUPO.some((c) => c.valor === cor);
  const propria = daCasa ? "" : cor;
  const [outra, setOutra] = useState(propria);
  useEffect(() => setOutra(propria), [propria]);
  const pintar = (valor: string) => void grupos.mudar(`A cor de ${grupo.nome} mudou.`, (l) => mudarCor(l, grupo.nome, valor || null));
  const outros = grupos.nomes().filter((n) => n !== grupo.nome);
  return (
    <div className="editor-de-grupo" data-regiao="editor-de-grupo">
      <span className="explica">Nome</span>
      <input className="campo" aria-label="nome do grupo" value={nome} onChange={(e) => setNome(e.target.value)} />
      <button type="button" className="secundario" disabled={!nome.trim() || nome.trim() === grupo.nome} onClick={async () => (await grupos.renomear(grupo.nome, nome)) && virou(nome.trim())}>
        Renomear
      </button>
      <span className="explica">Cor</span>
      <select className="campo" aria-label="cor do grupo" value={daCasa || !cor ? cor : "outra"} onChange={(e) => e.target.value !== "outra" && pintar(e.target.value)}>
        <option value="">sem cor</option>
        {CORES_DO_GRUPO.map((c) => (
          <option key={c.valor} value={c.valor}>
            {c.rotulo}
          </option>
        ))}
        {!daCasa && cor ? <option value="outra">{cor}</option> : null}
      </select>
      <span />
      <span className="explica">Outra cor</span>
      <input className="campo mono" aria-label="outra cor" placeholder="#2A5BD7" value={outra} onChange={(e) => setOutra(e.target.value)} />
      <button type="button" className="secundario" disabled={!outra.trim() || outra.trim() === cor || !corVale(outra)} onClick={() => pintar(outra.trim())}>
        Pintar
      </button>
      <span className="explica">Juntar a</span>
      <select className="campo" aria-label="juntar a" value={destino} disabled={!outros.length} onChange={(e) => setDestino(e.target.value)}>
        <option value="">escolha o grupo que fica</option>
        {outros.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      <button type="button" className="secundario" disabled={!destino} onClick={async () => (await grupos.juntar(grupo.nome, destino)) && virou(destino)}>
        Juntar
      </button>
    </div>
  );
}

function Proposta({ grupos }: { grupos: Grupos }) {
  const [texto, setTexto] = useState("");
  useEffect(() => {
    let vivo = true;
    void grupos.proposta().then((t) => vivo && setTexto(t));
    return () => {
      vivo = false;
    };
  }, [grupos]);
  return (
    <>
      <p className="explica">
        A lista fica nas suas notas, em <span className="mono">_meta/grupos.md</span>, e as IAs das sessões também a leem. Cada grupo é uma linha que começa com ##. Nada se grava antes de Criar a lista.
      </p>
      <textarea className="campo proposta-de-grupos" aria-label="texto da lista de grupos" spellCheck={false} value={texto} onChange={(e) => setTexto(e.target.value)} />
      <div className="botoes">
        <button type="button" className="primario" disabled={!/^\s*## \S/m.test(texto)} onClick={() => void grupos.criarLista(texto)}>
          Criar a lista
        </button>
      </div>
    </>
  );
}

export function SecaoDosGrupos(p: { grupos: Grupos }) {
  const grupos = useMudancas(p.grupos);
  const [escolhido, setEscolhido] = useState("");
  const [novo, setNovo] = useState("");
  const lista = grupos.lista?.grupos.filter((g) => g.nome !== SEM_GRUPO) ?? [];
  const atual = lista.find((g) => g.nome === escolhido) ?? lista[0];
  const padroes = grupos.lista ? avisosDosGrupos(grupos.lista) : [];
  const criar = async () => {
    if (novo.trim() && (await grupos.criar(novo))) {
      setEscolhido(novo.trim());
      setNovo("");
    }
  };
  return (
    <section className="grupo" data-regiao="grupos">
      <h2>Grupos de sessões</h2>
      {grupos.estado === "sem-lista" ? (
        <Proposta grupos={grupos} />
      ) : (
        <>
          <p className="explica">Na lateral, as sessões do mesmo grupo ficam juntas. O nome e a cor valem em todo computador que usa estas notas.</p>
          <ul className="lista-de-grupos" data-rolagem="grupos">
            {lista.map((g) => (
              <li key={g.nome}>
                <button type="button" aria-pressed={g === atual} onClick={() => setEscolhido(g.nome)}>
                  <Aro cor={corDoGrupo(g)} />
                  <span className="nome-da-sessao">{g.nome}</span>
                  <span className="explica">{resumo(g)}</span>
                </button>
              </li>
            ))}
          </ul>
          {atual ? <Editor key={atual.nome} grupos={grupos} grupo={atual} virou={setEscolhido} /> : null}
          <div className="conta-nova">
            <input className="campo" aria-label="nome do grupo novo" placeholder="grupo novo" value={novo} onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void criar()} />
            <button type="button" className="secundario" disabled={!novo.trim() || !lista.length} onClick={() => void criar()}>
              Criar grupo
            </button>
          </div>
        </>
      )}
      <p className={grupos.aviso?.erro || (!grupos.aviso && padroes.length) ? "aviso-dos-grupos erro" : "aviso-dos-grupos"} data-regiao="aviso-dos-grupos" aria-live="polite">
        <span>{grupos.aviso?.texto ?? (padroes.length ? `Regra que não vale: ${padroes.join("; ")}.` : "")}</span>
        {grupos.aviso?.desfaz ? (
          <button type="button" className="link" onClick={() => void grupos.desfazer()}>
            Desfazer
          </button>
        ) : null}
      </p>
    </section>
  );
}
