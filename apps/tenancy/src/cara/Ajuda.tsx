// O ? de cada tela da cara nova: o que aquela tela faz, em uma ou duas frases.
// Cada texto sai do que a tela faz neste aplicativo; página nova sem texto não compila.
import { useRef, useState } from "react";
import type { Pagina } from "../casca/Lateral";
import { Icone } from "./icones";
import { NOME_DA_PAGINA } from "./Menu";
import "./ajustes.css";

export const AJUDA: Record<Pagina, string> = {
  agora: "Junta o que espera você e os seus cartões, e o que tem botão de resposta se resolve aqui, com 10 segundos para desfazer. Pagamento, cobrança e o resto se resolvem no Tenancy web, que abre no navegador.",
  quadro: "Os cartões da empresa, com busca, filtros e a Review: aqui você lê, comenta e passa um cartão entre Backlog e Fazendo. Levar para Feito é no Agora ou na página da sessão do cartão que terminou, quando o botão aparece, e o resto se faz no Tenancy web.",
  mensagens: "As conversas da empresa. Você lê e responde por aqui, e nada sai sem você mandar.",
  agentes: "A página dos agentes do Tenancy abre numa janela própria. Daqui você traz essa janela para a frente ou abre de novo.",
  conta: "Quem entrou neste computador e o que essa pessoa alcança na empresa. Sair da conta apaga a chave de acesso guardada aqui.",
  bancada: "Cada sessão é um terminal numa pasta, com a IA que você escolheu ou sem nenhuma. Trocar de página não encerra nenhuma sessão.",
  notas: "As suas notas, que são arquivos neste computador. Aqui você procura, lê e escreve, e o que escreve se grava sozinho.",
  ajustes: "O que você escolhe para este computador, em cinco abas. Trocar de aba não muda nenhuma escolha.",
  novidades: "O que mudou em cada versão do aplicativo, da mais nova para a mais antiga.",
  "para-continuar": "Os pedidos prontos para seguir numa sessão nova, na ordem das suas notas. Abrir começa a sessão e entrega o pedido à IA.",
  envios: "O que precisa sair para alguém. O aplicativo copia e guarda; quem manda é você.",
  "fora-da-main": "O trabalho das sessões que a main do repositório ainda não tem. Nada aqui some sozinho.",
  relatorio: "Quanto a IA trabalhou no período, em que pastas e quando, e quanto do limite de cada conta já foi. Só lê os registros deste computador.",
  "o-que-a-ia-fez": "O que as sessões deixaram no git dos seus repositórios, com o que dá para desfazer, o que falta juntar e as horas.",
  rotinas: "Os pedidos que se repetem na hora marcada, com o aplicativo aberto. Nenhuma rotina nasce ligada: quem liga é você.",
  maquinas: "Onde cada sessão sua está rodando: as deste computador, com o que para se você sair ou desligar, e o que as suas outras máquinas contaram ao Tenancy. Esta página só lê.",
  "nova-sessao": "Abre uma sessão: você escolhe a pasta e a IA e, se quiser, o grupo e o nome. Com Quem responde ligado nos Ajustes, você também escreve o pedido aqui e vê a sugestão de IA, modelo e esforço, que só vale se você usar.",
};

/** O ? e a folha dele, que entra por cima da página: nada atrás dela se mexe. */
export function Ajuda({ pagina }: { pagina: Pagina }) {
  const [aberta, setAberta] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const fechar = () => {
    setAberta(false);
    botao.current?.focus();
  };
  return (
    <>
      <button ref={botao} type="button" className="cn-ajuda" data-regiao="botao-da-ajuda" aria-label="Ajuda desta tela" title="Ajuda desta tela" aria-expanded={aberta} onClick={() => setAberta(!aberta)}>
        <Icone nome="ajuda" />
      </button>
      {aberta ? (
        <aside className="cn-folha-da-ajuda" role="dialog" aria-label={`Ajuda: ${NOME_DA_PAGINA[pagina]}`} onKeyDown={(e) => e.key === "Escape" && fechar()}>
          <header>
            <h2>{NOME_DA_PAGINA[pagina]}</h2>
            <button type="button" className="secundario" autoFocus onClick={fechar}>
              Fechar a ajuda
            </button>
          </header>
          <p>{AJUDA[pagina]}</p>
        </aside>
      ) : null}
    </>
  );
}
