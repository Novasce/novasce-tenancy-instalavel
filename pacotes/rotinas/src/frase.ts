// A rotina nasce de uma frase: "Todo dia útil às 9h, diz quem ficou sem resposta". Sai daqui
// o dia, a hora, o pedido e um nome. O que a frase não diz fica em branco, e a tela pergunta.
import { diasEmOrdem, TODOS, UTEIS } from "./rotina";

export interface LidoDaFrase {
  nome: string;
  pedido: string;
  dias: number[];
  hora: string | null;
}

const DIA = "domingos?|segundas?|ter[cç]as?|quartas?|quintas?|sextas?|s[aá]bados?";
const UM_DIA = `(?:${DIA})(?:[- ]feiras?)?`;
/** Letra em português: o `\b` do JavaScript não conhece acento. */
const ANTES = "(?<![\\p{L}\\d])";
const DEPOIS = "(?![\\p{L}\\d])";
const re = (corpo: string) => new RegExp(`${ANTES}(?:${corpo})${DEPOIS}`, "iu");

const DE_SEGUNDA_A_SEXTA = re("de segunda(?:-feira)? (?:a|à|até) sexta(?:-feira)?");
const DIAS_UTEIS = re("(?:em |nos )?(?:todos? (?:os )?)?dias? [uú]t(?:il|eis)");
const FIM_DE_SEMANA = re("(?:em |no |nos |aos )?(?:todos? (?:os |o )?)?fi(?:m|ns) de semana");
/** "todo dia 5" é do mês, que ainda não há: não vira "todo dia". */
const TODO_DIA = re("(?:todos os dias|todo (?:santo )?dia|diariamente)(?! \\d{1,2}(?! ?h|[:\\d]))");
/** "toda segunda", "às terças e quintas", "na sexta": a palavra antes diz que é o dia, e não "a segunda via". */
const NOS_DIAS = re(`(?:tod[oa]s? (?:[ao]s? )?|[aà]s |aos |n[ao]s? )(${UM_DIA}(?:(?:, | e |, e )(?:tod[oa]s? |[aà]s |aos |n[ao]s? )?${UM_DIA})*)`);

const MEIO_DIA = re("(?:ao |às |as )?meio[- ]dia");
const MEIA_NOITE = re("(?:à |a )?meia[- ]noite");
/** "às 9h", "9h30", "às 9:30", "às 18 horas"; número solto só com o "às" antes. */
const RELOGIO = re("(?:[aà]s |pelas )?(\\d{1,2})(?: ?h(?:oras?)? ?(?:e )?(\\d{2})?(?: ?min(?:utos)?)?|:(\\d{2}) ?h?)|[aà]s (\\d{1,2})(?! ?[\\d/])");

const numeroDoDia = (nome: string) => ["dom", "seg", "ter", "qua", "qui", "sex", "sab"].indexOf(nome.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().slice(0, 3));
const PEQUENAS = new Set("a as o os da do das dos de e em no na nos nas um uma para por com sem que quem eu meu minha".split(" "));
const maiuscula = (t: string) => t.slice(0, 1).toUpperCase() + t.slice(1);

function nomeDe(pedido: string): string {
  const palavras = pedido.split(/\s+/).slice(0, 5);
  while (palavras.length > 1 && PEQUENAS.has(palavras.at(-1)!.toLowerCase())) palavras.pop();
  return palavras.join(" ").replace(/[,.;:]+$/, "").slice(0, 60) || "Rotina";
}

export function lerFrase(frase: string): LidoDaFrase {
  let resto = frase.normalize("NFC").replace(/\s+/g, " ").trim();
  const tirar = (r: RegExp): RegExpExecArray | null => {
    const m = r.exec(resto);
    if (m) resto = `${resto.slice(0, m.index)} ${resto.slice(m.index + m[0].length)}`;
    return m;
  };
  let dias: number[] = [];
  if (tirar(DE_SEGUNDA_A_SEXTA) || tirar(DIAS_UTEIS)) dias = UTEIS;
  else if (tirar(FIM_DE_SEMANA)) dias = [0, 6];
  else if (tirar(TODO_DIA)) dias = TODOS;
  else {
    const m = tirar(NOS_DIAS);
    if (m) dias = diasEmOrdem((m[1].match(new RegExp(DIA, "giu")) ?? []).map(numeroDoDia));
  }
  let hora: string | null = null;
  if (tirar(MEIO_DIA)) hora = "12:00";
  else if (tirar(MEIA_NOITE)) hora = "00:00";
  else {
    const m = RELOGIO.exec(resto);
    const [h, min] = m ? [Number(m[1] ?? m[4]), Number(m[2] ?? m[3] ?? 0)] : [99, 0];
    // "às 25h" não é hora: a frase fica como está, e a tela pergunta.
    if (h < 24 && min < 60) {
      tirar(RELOGIO);
      hora = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
    }
  }
  const pedido = maiuscula(resto.replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1").replace(/([,;:])[,;:.]+/g, "$1").replace(/^[\s,.;:]+|[\s,;:]+$/g, ""));
  return { nome: nomeDe(pedido), pedido, dias: [...dias], hora };
}
