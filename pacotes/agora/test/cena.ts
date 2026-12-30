// A sexta de exemplo do redesenho, com nomes fictícios: sete coisas, fora de ordem de propósito.
import { item, type ItemDoAgora } from "../src";

export const as = (hora: string, dia = "2026-11-20") => Date.parse(`${dia}T${hora}:00-03:00`);
export const linhas = [
  { slug: "ATELIE", kind: "CASA", nome: "Ateliê", papel: "ADMIN" },
  { slug: "LOJA", kind: "LINHA", nome: "Loja", papel: "ADMIN" },
  { slug: "OFICINA", kind: "LINHA", nome: "Oficina", papel: "SOCIO" },
];

export const sexta: ItemDoAgora[] = [
  item({ id: "review", tipo: "review", linha: "LOJA", titulo: "3 entregas para aceitar", desde: as("06:00") }),
  item({ id: "pix", tipo: "dinheiro", linha: "ATELIE", titulo: "Chegou um Pix", desde: as("07:52") }),
  item({ id: "pergunta", tipo: "pergunta", linha: "LOJA", titulo: "A Loja pergunta", desde: as("07:58"), local: true }),
  item({ id: "envio", tipo: "envio", linha: "OFICINA", titulo: "Envio pronto", desde: as("07:00"), local: true }),
  item({ id: "merge", tipo: "mesclar", linha: "LOJA", titulo: "Mesclar a peça", alcance: "Não volta atrás.", desde: as("08:05"), local: true }),
  item({ id: "destravou", tipo: "destravou", linha: "ATELIE", titulo: "Destravou: as guias", desde: as("07:45"), local: true }),
  item({ id: "zap", tipo: "mensagem", linha: "ATELIE", titulo: "Ana escreveu", desde: as("07:40") }),
];
