// A conta: entrar (a tela do primeiro acesso do Mac) e, dentro, quem é e o que
// alcança. A senha vive só no campo e some quando a pessoa entra. As duas telas
// têm lugar reservado para cada recado: trocar de estado não move nada.
import { useEffect, useState, type FormEvent } from "react";
import { rotuloDoPapel, type Conta, type EstadoDaConta } from "@novasce/tenancy";
import marca from "../../src-tauri/icons/128x128.png";
import { useConta } from "./usar";

export function PaginaDaConta(p: { conta: Conta; agoraNao: () => void }) {
  const e = useConta(p.conta);
  return e.fase === "dentro" ? <QuemEntrou conta={p.conta} e={e} /> : <Entrada conta={p.conta} e={e} agoraNao={p.agoraNao} />;
}

function recadoDaEntrada(e: EstadoDaConta): { texto: string; erro: boolean } {
  if (e.recado) return { texto: e.recado, erro: true };
  if (e.fase === "conferindo") return { texto: "Conferindo a sua sessão neste computador…", erro: false };
  return { texto: "", erro: false };
}

function Entrada(p: { conta: Conta; e: EstadoDaConta; agoraNao: () => void }) {
  const [email, setEmail] = useState(p.conta.ultimoEmail);
  const [senha, setSenha] = useState("");
  const entrando = p.e.fase === "entrando";
  const recado = recadoDaEntrada(p.e);
  const enviar = (ev: FormEvent) => {
    ev.preventDefault();
    void p.conta.entrar(email, senha);
  };
  return (
    <div className="entrada" data-pagina="conta" data-fase={p.e.fase}>
      <section className="entrada-lado" data-regiao="entrada-lado">
        <div className="entrada-marca">
          <img src={marca} width={30} height={30} alt="" />
          <strong>Tenancy</strong>
        </div>
        <p className="explica">da Novasce</p>
        <h1>Seu trabalho, no contexto certo.</h1>
        <p className="explica">O aplicativo mostra o dia, a linha e o caminho. A operação completa continua no Tenancy web.</p>
      </section>
      <form className="entrada-formulario" onSubmit={enviar} aria-busy={entrando} aria-label="Entrar no Tenancy">
        <h2 data-regiao="entrada-titulo">Entrar</h2>
        <p className="explica">A mesma conta do Tenancy web.</p>
        <label data-regiao="campo-email">
          <span className="rotulo-de-campo">E-MAIL</span>
          <input className="campo" type="email" name="email" autoComplete="username" autoCapitalize="none" spellCheck={false} readOnly={entrando} value={email} onChange={(ev) => setEmail(ev.target.value)} />
        </label>
        <label data-regiao="campo-senha">
          <span className="rotulo-de-campo">SENHA</span>
          <input className="campo" type="password" name="senha" autoComplete="current-password" readOnly={entrando} value={senha} onChange={(ev) => setSenha(ev.target.value)} />
        </label>
        <div className="entrada-botoes">
          <button type="submit" className="primario" data-regiao="botao-entrar" aria-disabled={entrando}>
            {entrando ? "Entrando…" : "Entrar"}
          </button>
          <button type="button" className="secundario" data-regiao="botao-agora-nao" onClick={p.agoraNao}>
            Agora não
          </button>
        </div>
        <p className={recado.erro ? "recado-reservado perigo-texto" : "recado-reservado explica"} data-regiao="recado-da-conta" aria-live="polite">
          {recado.texto}
        </p>
        <p className="recado-reservado alerta-texto" data-regiao="aviso-do-cofre" aria-live="polite">
          {p.e.avisoDoCofre}
        </p>
        <p className="explica entrada-nota" data-regiao="entrada-nota">A chave de acesso fica no cofre deste computador e vale pelo prazo que o servidor assinou. Sair apaga.</p>
      </form>
    </div>
  );
}

function QuemEntrou(p: { conta: Conta; e: EstadoDaConta }) {
  const { eu, linhas, recado, avisoDoCofre } = p.e;
  // Abrir a página lê as linhas de novo: um acesso dado ou tirado no web aparece aqui.
  useEffect(() => void p.conta.atualizarLinhas(), [p.conta]);
  return (
    <div className="pagina" data-pagina="conta" data-fase="dentro">
      <h1>Conta</h1>
      <section className="grupo">
        <h2 className="uma-linha">{eu?.nome ?? "Você entrou"}</h2>
        <p className="explica uma-linha">{eu?.email ?? "Os seus dados aparecem quando o Tenancy responder."}</p>
        <div className="botoes">
          <button type="button" className="secundario" onClick={() => void p.conta.atualizar()}>
            Atualizar
          </button>
          <button type="button" className="secundario" onClick={() => void p.conta.sair()}>
            Sair da conta
          </button>
        </div>
        <p className="recado-reservado perigo-texto" data-regiao="recado-da-conta" aria-live="polite">
          {recado}
        </p>
        <p className="recado-reservado alerta-texto" data-regiao="aviso-do-cofre" aria-live="polite">
          {avisoDoCofre}
        </p>
      </section>
      <section className="grupo" data-regiao="linhas-da-conta">
        <h2>O que você alcança</h2>
        <ul className="lista-de-regras">
          {linhas.map((l) => (
            <li key={l.slug} className="linha-da-conta">
              <span className="uma-linha">{l.nome}</span>
              <span className="explica">{rotuloDoPapel(l)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** A sessão venceu: o resto do app segue, e entrar de novo fica a um clique. */
export function FaixaDaSessaoVencida(p: { depois: () => void; entrar: () => void }) {
  return (
    <div className="faixa-do-pe" data-regiao="sessao-vencida">
      <div className="textos">
        <strong>Sua sessão do Tenancy venceu. Entre de novo; nada neste computador se perdeu.</strong>
        <span className="explica">A sua IA, as Sessões e os seus arquivos seguem funcionando.</span>
      </div>
      <button type="button" className="secundario" onClick={p.depois}>
        Depois
      </button>
      <button type="button" className="primario" onClick={p.entrar}>
        Entrar de novo
      </button>
    </div>
  );
}
