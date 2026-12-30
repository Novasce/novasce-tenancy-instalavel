// O aro da cor do grupo, 8 px, com os nomes de cor que o Mac usa no arquivo.
const TOKENS: Record<string, string> = {
  novasce: "--nv-acento",
  teal: "--nv-acento",
  casa: "--nv-acento",
  food: "--nv-grupo-food",
  "novasce-food": "--nv-grupo-food",
  elmoo: "--nv-grupo-vermelho",
  legal: "--nv-grupo-legal",
  legaltech: "--nv-grupo-legal",
  "novasce-legal": "--nv-grupo-legal",
  pessoal: "--nv-cinza",
  cinza: "--nv-cinza",
};

/** As cores que a tela oferece; qualquer outra se escreve como #RRGGBB. */
export const CORES_DO_GRUPO = [
  { valor: "novasce", rotulo: "Verde-azulado" },
  { valor: "food", rotulo: "Vermelho" },
  { valor: "legal", rotulo: "Azul-escuro" },
  { valor: "pessoal", rotulo: "Cinza" },
];

const HEX = /^#?([0-9a-f]{6})$/;

/** A cor na tela, clara ou escura conforme o tema; sem cor, ou com uma que não vale, o aro some e o lugar fica. */
export function corDaTela(cor: string | null): string {
  const c = (cor ?? "").trim().toLowerCase();
  const hex = HEX.exec(c);
  return hex ? `#${hex[1]}` : Object.hasOwn(TOKENS, c) ? `var(${TOKENS[c]})` : "transparent";
}

export const corVale = (cor: string): boolean => corDaTela(cor) !== "transparent";

export function Aro({ cor }: { cor: string | null }) {
  return <span className="aro" aria-hidden="true" style={{ borderColor: corDaTela(cor) }} />;
}
