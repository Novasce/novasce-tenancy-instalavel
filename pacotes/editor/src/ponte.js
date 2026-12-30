// A PONTE com o app e o que os dois lados compartilham. O app manda o texto, os nomes das notas e
// os dados das visões; daqui saem as mudanças e os cliques, para a função que o app deu em `ligar`.
// Nada aqui fala com a rede, com o disco nem com o Tauri.
import {StateEffect} from "@codemirror/state"

let ouvinte = () => {}

export function ligar(f) { ouvinte = f }

export function ponte(mensagem) { ouvinte(mensagem) }

// O nome que a pessoa deu à IA, para o bloco que ela escreve dizer quem é; sem nome, "a sua IA".
export const ia = {nome: "Sua IA", noComeco: "A sua IA"}

// As notas do espaço, para completar o [[ e saber se um link existe.
export const notas = {lista: [], nomes: new Set()}

// Comparar nome com acento só vale com as duas pontas na mesma forma (NFC).
const forma = s => s.normalize("NFC").toLowerCase()

export function definirNotas(lista) {
  notas.lista = lista
  notas.nomes = new Set()
  for (const n of lista) {
    notas.nomes.add(forma(n.nome))
    notas.nomes.add(forma(n.caminho).replace(/\.md$/, ""))
    for (const a of n.apelidos || []) notas.nomes.add(forma(a))
  }
}

// O alvo de um [[link]] existe? Pelo nome, pelo caminho ou pelo apelido, sem o .md, como no Obsidian.
export function existe(alvo) {
  const a = forma(alvo.trim()).replace(/\.md$/, "")
  if (!a) return true
  return notas.nomes.has(a) || notas.nomes.has(a.split("/").pop())
}

// Os dados das visões vivas, pela chave do bloco. A versão muda a cada chegada: o desenho refaz.
// Sem protótipo: a chave é texto da nota, e "__proto__" não pode ser mais que um nome.
export const visoes = {modelos: Object.create(null), versoes: Object.create(null), pedidas: new Set()}
export const visoesMudaram = StateEffect.define()
export const notasMudaram = StateEffect.define()

// A chave de um bloco ```tenancy: as linhas com conteúdo, aparadas. O app devolve com ela.
export function chaveDaVisao(parametros) {
  return parametros.split("\n").map(l => l.trim()).filter(l => l).join("\n")
}

export function pedirVisao(chave, parametros) {
  if (visoes.pedidas.has(chave)) return
  visoes.pedidas.add(chave)
  // O pedido sai no meio de um desenho: a resposta não pode mexer no editor antes de ele acabar.
  queueMicrotask(() => ponte({tipo: "pedirVisao", chave, parametros}))
}
