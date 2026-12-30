// Atualizar sem fechar (UC50): a faixa do pé. O app aberto nunca fecha sozinho:
// antes de trocar, a faixa diz o que está aberto e o que não foi gravado.
import { faixaDe, textoDaAtualizacao, type EstadoDaAtualizacao, type Modo } from "@novasce/atualizar";
import type { Bancada } from "../bancada/bancada";
import { nomeDaPasta } from "../bancada/bancada";
import { temGit } from "../bancada/repos";

export interface Impacto {
  /** Os nomes das sessões abertas, que a troca encerra. */
  sessoes: string[];
  /** As pastas das sessões abertas com mudança que o git ainda não gravou. */
  naoGravado: string[];
  /** Caminho da imagem do sistema: vale depois de reiniciar o computador. */
  aoReiniciar: boolean;
}

export async function impactoDaAtualizacao(bancada: Bancada, aoReiniciar: boolean): Promise<Impacto> {
  const abertas = bancada.abertas();
  const naoGravado: string[] = [];
  const home = bancada.mao.arquivos.home();
  for (const pasta of new Set(abertas.map((s) => s.pasta))) {
    if (!(await temGit(bancada.mao, pasta))) continue;
    const st = await bancada.mao.git(pasta, ["status", "--porcelain"]);
    if (st.codigo === 0 && st.saida.trim()) naoGravado.push(nomeDaPasta(pasta, home));
  }
  return { sessoes: abertas.map((s) => s.nome), naoGravado, aoReiniciar };
}

/** O que a pessoa leu ainda é o que vai fechar? */
export const mesmoImpacto = (a: Impacto, b: Impacto): boolean => JSON.stringify(a) === JSON.stringify(b);

/** "Peça A, Peça B e Terminal"; acima de três, "e mais N". */
function nomes(lista: string[]): string {
  const [a, b, c, ...resto] = lista;
  if (resto.length) return `${a}, ${b}, ${c} e mais ${resto.length}`;
  return lista.length > 1 ? `${lista.slice(0, -1).join(", ")} e ${lista.at(-1)}` : a;
}

export function textoDoImpacto(i: Impacto, modo: Modo = "ao-lado"): { titulo: string; texto: string } {
  if (i.aoReiniciar) return { titulo: "A versão nova vale quando o computador reiniciar.", texto: "O app aberto continua como está até lá." };
  const verbo = modo === "ao-lado" ? "Reabrir" : "Atualizar";
  const n = i.sessoes.length;
  const sessoes = n === 0 ? `${verbo} não encerra nenhuma sessão.` : n === 1 ? `${verbo} encerra 1 sessão.` : `${verbo} encerra ${n} sessões.`;
  const abertas = n ? `${n === 1 ? "Aberta" : "Abertas"}: ${nomes(i.sessoes)}. ` : "";
  const texto = i.naoGravado.length ? `Mudança não gravada em ${i.naoGravado.join(", ")}.` : "Nada fica sem gravar.";
  return { titulo: `Há uma versão nova pronta. ${sessoes}`, texto: abertas + texto };
}

export function FaixaDeAtualizar(p: { impacto: Impacto; modo?: Modo; depois: () => void; reabrir: () => void }) {
  const t = textoDoImpacto(p.impacto, p.modo);
  return (
    <div className="faixa-do-pe acento inteira" data-regiao="atualizar">
      <div className="textos" aria-live="polite">
        <strong>{t.titulo}</strong>
        <span className="explica">{t.texto}</span>
      </div>
      <button type="button" className="secundario" onClick={p.depois}>
        Depois
      </button>
      {p.impacto.aoReiniciar ? null : (
        <button type="button" className="primario" onClick={p.reabrir}>
          {p.modo === "ao-fechar" ? "Fechar e atualizar" : "Encerrar e reabrir"}
        </button>
      )}
    </div>
  );
}

/** Antes de estar pronta: o aviso, o andamento e a falha do que a pessoa pediu. Nada aqui encerra sessão. */
export function FaixaDaVersao(p: { estado: EstadoDaAtualizacao; depois: () => void; baixar: () => void; trocar: () => void }) {
  const qual = faixaDe(p.estado);
  const t = textoDaAtualizacao(p.estado);
  return (
    <div className="faixa-do-pe acento inteira" data-regiao="atualizar" data-qual={qual}>
      <div className="textos" aria-live="polite">
        <strong>{t.titulo}</strong>
        <span className="explica">{t.texto}</span>
      </div>
      <button type="button" className="secundario" onClick={p.depois}>
        {qual === "baixando" ? "Esconder" : "Depois"}
      </button>
      {qual === "disponivel" || qual === "falhou" ? (
        <button type="button" className="primario" onClick={p.estado.passo === "instalar" ? p.trocar : p.baixar}>
          {qual === "disponivel" ? "Atualizar" : "Tentar de novo"}
        </button>
      ) : null}
    </div>
  );
}
