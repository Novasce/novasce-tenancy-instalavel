// O bloco Versão dos Ajustes: em que ponto a atualização está e o botão da vez.
// Cada parte tem lugar reservado: mudar de estado não move nada.
import { useSyncExternalStore } from "react";
import { podeBaixar, podeConferir, textoDaAtualizacao, type Atualizacao, type EstadoDaAtualizacao } from "@novasce/atualizar";

export function useAtualizacao(a: Atualizacao): EstadoDaAtualizacao {
  return useSyncExternalStore(a.ouvir, a.ver);
}

/** O botão da vez, ou nenhum. */
export function acaoDaVez(e: EstadoDaAtualizacao): { rotulo: string; passo: "baixar" | "instalar" } | null {
  if (podeBaixar(e)) return { rotulo: e.fase === "falhou" ? "Tentar de novo" : e.modo === "ao-lado" ? "Atualizar" : "Baixar", passo: "baixar" };
  if (e.fase === "pronta") return { rotulo: e.modo === "ao-lado" ? "Encerrar e reabrir" : "Fechar e atualizar", passo: "instalar" };
  if (e.fase === "falhou" && e.passo === "instalar") return { rotulo: "Tentar de novo", passo: "instalar" };
  return null;
}

export function BlocoDaVersao(p: { atualizacao: Atualizacao; novidades: () => void }) {
  const e = useAtualizacao(p.atualizacao);
  const t = textoDaAtualizacao(e);
  const acao = acaoDaVez(e);
  return (
    <section className="grupo" data-regiao="versao">
      <h2>Versão</h2>
      <div className="versao-textos" data-regiao="versao-textos" data-fase={e.fase} aria-live="polite">
        <strong>{t.titulo}</strong>
        <p className="explica">{t.texto}</p>
      </div>
      <div className="versao-botoes" data-regiao="versao-botoes">
        <button type="button" className="secundario" onClick={p.novidades}>
          Novidades
        </button>
        <button type="button" className="secundario" disabled={!podeConferir(e)} onClick={() => void p.atualizacao.conferir(true)}>
          Procurar agora
        </button>
        {acao ? (
          // Trocar encerra sessões: daqui só abre a faixa, que diz o que fecha e pergunta.
          <button type="button" className="primario" onClick={() => (acao.passo === "baixar" ? void p.atualizacao.baixar() : p.atualizacao.mostrar())}>
            {acao.rotulo}
          </button>
        ) : null}
      </div>
    </section>
  );
}
