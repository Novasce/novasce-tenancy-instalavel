// O texto de uma mensagem é de qualquer origem: aqui ele só se divide em pedaços, que a tela põe como texto.
import { hostDoLink } from "@novasce/agora";

export type Trecho = { tipo: "texto" | "mencao" | "link"; texto: string };

const MENCAO = /@\[([^\]\n]{1,80})\]\([0-9a-fA-F-]{36}\)/;
const PEDACO = new RegExp(`${MENCAO.source}|https://[\\x21-\\x7e]+`, "g");

/** Tira do fim o que é da frase, não do endereço: a pontuação e o parêntese que não abriu dentro dele. */
function semAPontuacao(url: string): string {
  let u = url;
  for (;;) {
    const f = u.at(-1) ?? "";
    const sobra = (abre: string, fecha: string) => f === fecha && u.split(fecha).length > u.split(abre).length;
    if (!/[.,;:!?'"*_~`<>]/.test(f) && !sobra("(", ")") && !sobra("[", "]") && !sobra("{", "}")) return u;
    u = u.slice(0, -1);
  }
}

/** Só `https` sem usuário antes do host vira link, e o que se vê é o endereço inteiro. O resto fica como veio. */
export function trechos(texto: string): Trecho[] {
  const saida: Trecho[] = [];
  const por = (tipo: Trecho["tipo"], t: string) => {
    const antes = saida.at(-1);
    if (!t) return;
    if (tipo === "texto" && antes?.tipo === "texto") antes.texto += t;
    else saida.push({ tipo, texto: t });
  };
  let fim = 0;
  for (const m of texto.matchAll(PEDACO)) {
    por("texto", texto.slice(fim, m.index));
    fim = m.index + m[0].length;
    if (m[1] !== undefined) {
      por("mencao", `@${m[1]}`);
      continue;
    }
    const url = semAPontuacao(m[0]);
    if (hostDoLink(url)) {
      por("link", url);
      por("texto", m[0].slice(url.length));
    } else por("texto", m[0]);
  }
  por("texto", texto.slice(fim));
  return saida;
}

/** O texto como a pessoa lê, numa linha: a menção pelo nome. */
export const corrido = (texto: string): string => texto.replace(new RegExp(MENCAO.source, "g"), (_t, nome: string) => `@${nome}`).replace(/\s+/g, " ").trim();

/** O texto como o Tenancy grava: ele tira o que parece marcação e os sinais de menor e maior. */
export const comoGrava = (texto: string): string => texto.replace(/\r\n?/g, "\n").replace(/<[^>]*>/g, "").replace(/[<>]/g, "").trim();
