// OS BLOCOS DE VÁRIAS LINHAS: as propriedades (frontmatter), as visões vivas (```tenancy) e o
// bloco da IA (<!-- jarvis:marca -->, o formato no arquivo). Fora do cursor viram desenho; com o cursor dentro,
// voltam a ser texto. Decoração que cobre linhas inteiras só pode vir de um StateField.
import {EditorView, Decoration, WidgetType} from "@codemirror/view"
import {StateField} from "@codemirror/state"
import {VisaoWidget} from "./visoes.js"
import {visoesMudaram, chaveDaVisao, ia} from "./ponte.js"

// Os blocos do documento, de cima para baixo. Linhas em número (1 é a primeira). O mesmo documento
// se varre uma vez só: mexer o cursor numa nota grande não relê as linhas todas.
const jaAchados = new WeakMap()
export function acharBlocos(doc) {
  let achados = jaAchados.get(doc)
  if (!achados) jaAchados.set(doc, (achados = varrer(doc)))
  return achados
}

function varrer(doc) {
  const achados = []
  let n = 1
  if (doc.lines >= 2 && doc.line(1).text === "---") {
    for (let m = 2; m <= Math.min(doc.lines, 300); m++) {
      if (doc.line(m).text === "---") {
        achados.push({tipo: "propriedades", de: 0, ate: doc.line(m).to, primeira: 1, ultima: m})
        n = m + 1
        break
      }
    }
  }
  while (n <= doc.lines) {
    const linha = doc.line(n)
    if (/^```tenancy\s*$/.test(linha.text)) {
      let m = n + 1
      while (m <= doc.lines && !/^```\s*$/.test(doc.line(m).text)) m++
      if (m <= doc.lines) {
        const parametros = m > n + 1 ? doc.sliceString(doc.line(n + 1).from, doc.line(m - 1).to) : ""
        achados.push({tipo: "visao", de: linha.from, ate: doc.line(m).to, primeira: n, ultima: m, parametros})
        n = m + 1
        continue
      }
    }
    const j = /^<!-- jarvis:([\w-]+) -->$/.exec(linha.text)
    if (j) {
      const fecha = `<!-- /jarvis:${j[1]} -->`
      let m = n + 1
      while (m <= doc.lines && doc.line(m).text !== fecha) m++
      if (m <= doc.lines) {
        achados.push({tipo: "jarvis", marca: j[1], de: linha.from, ate: doc.line(m).to, primeira: n, ultima: m})
        n = m + 1
        continue
      }
    }
    n++
  }
  return achados
}

// As propriedades em pares "chave: valor"; lista em [a, b] ou em "- item" nas linhas seguintes.
export function lerPropriedades(texto) {
  const pares = []
  for (const linha of texto.split("\n")) {
    const item = /^\s+-\s+(.*)$/.exec(linha)
    if (item && pares.length) {
      const ultimo = pares[pares.length - 1]
      ultimo.valor = ultimo.valor ? ultimo.valor + ", " + item[1] : item[1]
      continue
    }
    const par = /^([^:#\s][^:]*):\s*(.*)$/.exec(linha)
    if (par) pares.push({chave: par[1].trim(), valor: par[2].trim().replace(/^\[(.*)\]$/, "$1").replace(/^["'](.*)["']$/, "$1")})
  }
  return pares
}

class PropriedadesWidget extends WidgetType {
  constructor(texto) { super(); this.texto = texto }
  eq(outro) { return outro.texto === this.texto }
  toDOM(view) {
    const raiz = document.createElement("div")
    raiz.className = "nv-propriedades"
    for (const p of lerPropriedades(this.texto)) {
      const linha = document.createElement("div")
      linha.className = "nv-propriedade"
      const chave = document.createElement("span")
      chave.className = "nv-propriedade-chave"
      chave.textContent = p.chave
      const valor = document.createElement("span")
      valor.className = "nv-propriedade-valor"
      valor.textContent = p.valor || "vazio"
      linha.append(chave, valor)
      raiz.append(linha)
    }
    raiz.addEventListener("mousedown", e => {
      e.preventDefault()
      view.dispatch({selection: {anchor: Math.min(view.state.doc.length, 4)}})
      view.focus()
    })
    return raiz
  }
  ignoreEvent() { return true }
}

// O alto e o pé dizem o nome que a pessoa deu à IA; o nome entra no eq para o desenho trocar quando ele muda.
class CabecaDoJarvis extends WidgetType {
  constructor(marca) { super(); this.marca = marca; this.nome = ia.nome }
  eq(outro) { return outro.marca === this.marca && outro.nome === this.nome }
  toDOM() {
    const raiz = document.createElement("div"), quem = this.nome.toUpperCase()
    raiz.className = "nv-jarvis-cabeca"
    raiz.textContent = this.marca === "briefing" ? quem + ": O BRIEFING DO DIA" : quem + " ESCREVEU ESTE BLOCO"
    return raiz
  }
  ignoreEvent() { return false }
}

class PeDoJarvis extends WidgetType {
  constructor() { super(); this.noComeco = ia.noComeco }
  eq(outro) { return outro.noComeco === this.noComeco }
  toDOM() {
    const raiz = document.createElement("div")
    raiz.className = "nv-jarvis-pe"
    raiz.textContent = this.noComeco + " escreve só neste bloco."
    return raiz
  }
  ignoreEvent() { return false }
}

function montar(state) {
  const deco = []
  const sel = state.selection.ranges
  const dentro = (de, ate) => sel.some(r => r.from <= ate && r.to >= de)
  const linhas = (b, classe) => {
    for (let n = b.primeira; n <= b.ultima; n++) deco.push(Decoration.line({class: classe}).range(state.doc.line(n).from))
  }
  for (const b of acharBlocos(state.doc)) {
    if (b.tipo === "propriedades") {
      if (dentro(b.de, b.ate)) linhas(b, "cm-cru")
      else {
        const texto = b.ultima > 2 ? state.doc.sliceString(state.doc.line(2).from, state.doc.line(b.ultima - 1).to) : ""
        deco.push(Decoration.replace({widget: new PropriedadesWidget(texto), block: true}).range(b.de, b.ate))
      }
    } else if (b.tipo === "visao") {
      if (dentro(b.de, b.ate)) linhas(b, "cm-cru")
      else deco.push(Decoration.replace({widget: new VisaoWidget(chaveDaVisao(b.parametros), b.parametros), block: true}).range(b.de, b.ate))
    } else if (b.tipo === "jarvis") {
      const abre = state.doc.line(b.primeira), fecha = state.doc.line(b.ultima)
      if (dentro(b.de, b.ate)) {
        deco.push(Decoration.line({class: "cm-cru"}).range(abre.from))
        deco.push(Decoration.line({class: "cm-cru"}).range(fecha.from))
      } else {
        deco.push(Decoration.replace({widget: new CabecaDoJarvis(b.marca), block: true}).range(abre.from, abre.to))
        deco.push(Decoration.replace({widget: new PeDoJarvis(), block: true}).range(fecha.from, fecha.to))
      }
      for (let n = b.primeira + 1; n < b.ultima; n++) deco.push(Decoration.line({class: "cm-jarvis"}).range(state.doc.line(n).from))
    }
  }
  return Decoration.set(deco, true)
}

export const blocos = StateField.define({
  create: state => montar(state),
  update(deco, tr) {
    if (tr.docChanged || tr.selection || tr.effects.some(e => e.is(visoesMudaram))) return montar(tr.state)
    return deco
  },
  provide: f => EditorView.decorations.from(f),
})

// As faixas que o desenho por linha (previa.js) não deve tocar: propriedades e visões.
export function faixasDeBloco(state) {
  return acharBlocos(state.doc).filter(b => b.tipo !== "jarvis").map(b => [b.de, b.ate])
}
