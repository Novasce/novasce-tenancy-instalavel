// A chave de aprovar de longe, nos Ajustes da cara nova. Nasce desligada, e o texto ao lado diz
// tudo o que sai deste computador: campo novo no contrato muda estas frases.
import type { Escolhas } from "../casca/preferencias";
import { useLonge, type Longe } from "./estado";

export const ROTULO_DE_LONGE = "Deixar aprovar pelo Tenancy a abertura de sessões neste computador";

export function SecaoDeLonge(p: { longe: Longe; eu: string | null; escolhas: () => Escolhas; mudar: (e: Escolhas) => void }) {
  const longe = useLonge(p.longe);
  const ligada = p.eu !== null && p.escolhas().abrirDeLonge === p.eu;
  const alternar = async () => {
    if (ligada) return p.mudar({ ...p.escolhas(), abrirDeLonge: null });
    const quem = await longe.ligar();
    // A conversa com o Tenancy demora: a escolha entra sobre as de agora.
    if (quem) p.mudar({ ...p.escolhas(), abrirDeLonge: quem });
  };
  const diz = longe.situacao();
  return (
    <section className="grupo" data-regiao="abrir-de-longe">
      <h2>Abrir de longe</h2>
      <button type="button" role="switch" className="interruptor" aria-checked={ligada} disabled={longe.ligando} onClick={() => void alternar()}>
        <span className="interruptor-trilho" aria-hidden="true" />
        {ROTULO_DE_LONGE}
      </button>
      <p className="explica">
        Quando a IA deixa um pedido novo em Para continuar, ele também aparece para você no Tenancy, onde você estiver. O seu sim lá, no navegador, abre a sessão aqui, com este aplicativo aberto desde o pedido e você na sua conta. O clique aqui continua valendo, e quem
        chega primeiro vence. A sessão aberta assim sempre pergunta antes de agir.
      </p>
      <p className="explica">
        <strong>Sai deste computador:</strong> o título e o porquê que a IA escreveu, o nome do modelo, o aviso de que a sessão pergunta antes, e o cadastro deste computador na sua conta, com um nome inventado.
      </p>
      <p className="explica">
        <strong>Não sai:</strong> o texto do pedido, o caminho, o nome da pasta e o nome deste computador na rede.
      </p>
      <p className={diz?.erro ? "resultado-reservado perigo-texto" : "resultado-reservado"} aria-live="polite" data-regiao="aviso-de-longe">
        {diz?.texto}
      </p>
    </section>
  );
}
