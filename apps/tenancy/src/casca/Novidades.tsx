// As Novidades: o que mudou em cada versão, da mais nova para a mais antiga.
// Só lê, e o texto da nota nunca vira endereço.
import { useEffect, useState } from "react";
import { blocos, dataDaNota, lerNovidades, rotaDasNovidades, type LidaDasNovidades, type NotaDeVersao } from "@novasce/atualizar";
import type { Conta } from "@novasce/tenancy";
import { useConta } from "../conta/usar";
import { EstadoDaTela } from "./estado";

function Nota({ nota, agora }: { nota: NotaDeVersao; agora: number }) {
  return (
    <article className="nota-de-versao">
      <h2>{nota.titulo}</h2>
      <p className="explica">{nota.data === null ? "" : dataDaNota(nota.data, agora)}</p>
      <div className="nota-corpo">
        {blocos(nota.corpo).map((b, i) => (b.tipo === "espaco" ? <div key={i} className="nota-espaco" /> : <p key={i} className={`nota-${b.tipo}`}>{b.texto}</p>))}
      </div>
    </article>
  );
}

export function PaginaDasNovidades(p: { conta: Conta; sistema: "linux" | "windows"; instalada: string; agora: number; entrar: () => void; voltar: () => void }) {
  const { fase } = useConta(p.conta);
  const [lida, setLida] = useState<LidaDasNovidades | null>(null);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    if (fase === "conferindo" || fase === "entrando") return;
    if (fase !== "dentro") return setLida({ falha: "sem-conta" });
    let vivo = true;
    setLida(null);
    void p.conta.pedir("GET", rotaDasNovidades(p.sistema)).then((r) => vivo && setLida(lerNovidades(r, p.instalada)));
    return () => {
      vivo = false;
    };
  }, [p.conta, p.sistema, p.instalada, fase, vez]);
  const denovo = { rotulo: "Tentar de novo", fazer: () => setVez((n) => n + 1) };
  return (
    <div className="pagina novidades" data-pagina="novidades" data-rolagem="novidades">
      <div className="novidades-topo" data-regiao="novidades-topo">
        <h1>Novidades</h1>
        <button type="button" className="secundario" onClick={p.voltar}>
          Voltar aos Ajustes
        </button>
      </div>
      <div className="novidades-lista" data-regiao="novidades-lista">
        {!lida ? (
          <EstadoDaTela estado="carregando" titulo="Lendo as novidades" texto="O que mudou em cada versão." />
        ) : "notas" in lida ? (
          lida.notas.length ? (
            lida.notas.map((n) => <Nota key={n.id} nota={n} agora={p.agora} />)
          ) : (
            <EstadoDaTela estado="vazio" titulo="Ainda não há novidades" texto="As notas de cada versão aparecem aqui." />
          )
        ) : lida.falha === "sem-conta" ? (
          <EstadoDaTela estado="sem-permissao" titulo="Entre para ler as novidades" texto="Elas vêm da sua conta do Tenancy." acao={{ rotulo: "Entrar", fazer: p.entrar }} />
        ) : lida.falha === "sem-acesso" ? (
          <EstadoDaTela estado="sem-permissao" titulo="Esta conta não lê as novidades" texto="Fale com quem administra o Tenancy." />
        ) : lida.falha === "sem-rede" ? (
          <EstadoDaTela estado="offline" titulo="Sem conexão" texto="Não deu para ler as novidades agora." acao={denovo} />
        ) : (
          <EstadoDaTela estado="erro" titulo="As novidades não vieram" texto="O Tenancy respondeu fora do esperado." acao={denovo} />
        )}
      </div>
    </div>
  );
}
