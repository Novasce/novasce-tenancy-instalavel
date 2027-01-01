// A conta dentro dos Ajustes da cara nova: quem entrou, o caminho até a página da Conta e
// como trocar a chave de acesso. O valor da chave nunca chega à tela.
import type { EstadoDaConta } from "@novasce/tenancy";

export function ContaNosAjustes({ e, abrir }: { e: EstadoDaConta; abrir: () => void }) {
  const dentro = e.fase === "dentro";
  return (
    <section className="grupo" data-regiao="conta-nos-ajustes">
      <h2>Sua conta</h2>
      <p className="explica uma-linha">{dentro ? [e.eu?.nome, e.eu?.email].filter(Boolean).join(", ") || "Você entrou." : e.fase === "conferindo" ? "Conferindo a conta…" : "Você não entrou neste computador."}</p>
      <div className="botoes">
        <button type="button" className="secundario" onClick={abrir}>
          Abrir a página da Conta
        </button>
      </div>
      <h3>Trocar a chave de acesso</h3>
      <p className="explica">Ela fica no cofre deste computador e nunca aparece na tela.</p>
      <ol className="aj-passos">
        <li>Abra a página da Conta e use Sair da conta: a chave guardada aqui se apaga.</li>
        <li>Entre de novo com o seu e-mail e a sua senha: uma chave nova vai para o cofre.</li>
      </ol>
    </section>
  );
}
