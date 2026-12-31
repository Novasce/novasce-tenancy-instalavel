// O alto das páginas da cara nova que têm uma lista e um lugar de trabalho (Notas, Mensagens,
// Envios e Para continuar): a frase, o que se escolhe ao lado e a frequência embaixo, sempre no
// mesmo lugar, para trocar de aba sem nada andar.
import { Frequencia } from "./Frequencia";
import "./pagina.css";

const ALTURA_DO_FIO = 18;

/** `lendo` acorda o fio: a leitura do disco ou da empresa ainda não chegou. */
export function Cabeca(p: { titulo: string; lendo: boolean; children?: React.ReactNode }) {
  return (
    <header className="cn-cabeca" data-regiao="cabeca-da-pagina">
      <h1 className="uma-linha" data-regiao="frase-da-pagina">{p.titulo}</h1>
      <div className="cn-cabeca-ao-lado">{p.children}</div>
      <Frequencia acordados={[p.lendo]} altura={ALTURA_DO_FIO} />
    </header>
  );
}

/** O número tem o lugar dele mesmo vazio: a aba não muda de largura quando a leitura chega. */
export interface Aba<T extends string> {
  id: T;
  rotulo: string;
  numero: number;
  /** O que o número conta, para quem passa o ponteiro. */
  conta?: string;
}

export function Abas<T extends string>(p: { rotulo: string; abas: Aba<T>[]; aberta: T; ir: (id: T) => void }) {
  return (
    <div className="cn-abas" role="tablist" aria-label={p.rotulo} data-regiao="abas-da-pagina">
      {p.abas.map((a) => (
        <button key={a.id} type="button" role="tab" data-regiao={`aba-${a.id}`} className={p.aberta === a.id ? "chip ativo" : "chip"} aria-selected={p.aberta === a.id} aria-label={a.rotulo} title={a.numero ? a.conta : undefined} onClick={() => p.ir(a.id)}>
          {a.rotulo}
          <span className="cn-numero" data-numero={a.id}>
            {a.numero ? (a.numero > 99 ? "99+" : a.numero) : ""}
          </span>
        </button>
      ))}
    </div>
  );
}

/** As iniciais de quem fala, ou o sinal de um canal. Só enfeita: o nome está escrito ao lado. */
export function Iniciais(p: { nome: string; canal?: boolean }) {
  const partes = p.nome.trim().split(/\s+/).filter(Boolean);
  const letras = [partes[0], partes.length > 1 ? partes[partes.length - 1] : undefined].map((x) => (x ? [...x][0] : "")).join("");
  return (
    <span className="cn-iniciais" aria-hidden="true">
      {p.canal ? "#" : letras.toUpperCase()}
    </span>
  );
}
