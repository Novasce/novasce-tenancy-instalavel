// A PRÉVIA AO VIVO, linha por linha: as marcas do Markdown somem quando o cursor sai delas
// (título, ênfase, código, link, citação), a lista vira bolinha, a tarefa vira caixa, e o
// [[link]] vira link. Com o cursor na linha, o texto volta a ser o que está no arquivo.
import {Decoration, ViewPlugin, WidgetType} from "@codemirror/view"
import {syntaxTree} from "@codemirror/language"
import {faixasDeBloco} from "./blocos.js"
import {existe, notasMudaram} from "./ponte.js"

class Bolinha extends WidgetType {
  eq() { return true }
  toDOM() { const s = document.createElement("span"); s.className = "nv-bolinha"; s.textContent = "•"; return s }
}

class Caixa extends WidgetType {
  constructor(marcada) { super(); this.marcada = marcada }
  eq(outro) { return outro.marcada === this.marcada }
  toDOM(view) {
    const c = document.createElement("input")
    c.type = "checkbox"
    c.className = "nv-caixa"
    c.checked = this.marcada
    c.addEventListener("mousedown", e => {
      e.preventDefault()
      if (e.button !== 0 || view.state.readOnly) return
      const pos = view.posAtDOM(c)
      const marca = view.state.doc.sliceString(pos, pos + 3)
      if (!/^\[[ xX]\]$/.test(marca)) return
      view.dispatch({changes: {from: pos + 1, to: pos + 2, insert: this.marcada ? " " : "x"}})
    })
    return c
  }
  ignoreEvent() { return true }
}

class Regua extends WidgetType {
  eq() { return true }
  toDOM() { const d = document.createElement("span"); d.className = "nv-regua"; return d }
}

// A imagem de dentro do vault aparece pelo nome: este app ainda não lê arquivo que não é texto.
class Imagem extends WidgetType {
  constructor(alvo) { super(); this.alvo = alvo }
  eq(outro) { return outro.alvo === this.alvo }
  toDOM() {
    const s = document.createElement("span")
    s.className = "nv-imagem"
    s.textContent = "Imagem: " + this.alvo
    return s
  }
}

const imagens = /\.(png|jpe?g|gif|webp|svg|heic)$/i

const titulo = /^ATXHeading(\d)$/
const setext = /^SetextHeading(\d)$/

function montar(view) {
  const {state} = view
  const doc = state.doc
  const sel = state.selection.ranges
  const linhasComCursor = new Set()
  for (const r of sel) {
    for (let n = doc.lineAt(r.from).number; n <= doc.lineAt(r.to).number; n++) linhasComCursor.add(n)
  }
  const naLinha = pos => linhasComCursor.has(doc.lineAt(pos).number)
  const dentro = (de, ate) => sel.some(r => r.from <= ate && r.to >= de)
  const blocos = faixasDeBloco(state)
  // O nó que cabe inteiro num bloco fica com o bloco. O Document começa no 0 e não cabe em nenhum.
  const noBloco = (de, ate) => blocos.some(([a, b]) => de >= a && ate <= b)
  const deco = []
  const esconder = (de, ate) => { if (ate > de) deco.push(Decoration.replace({}).range(de, ate)) }
  const linha = (pos, classe) => deco.push(Decoration.line({class: classe}).range(doc.lineAt(pos).from))
  const codigo = new Set(["InlineCode", "FencedCode", "CodeBlock", "CodeText", "CommentBlock", "HTMLBlock", "URL"])

  for (const {from, to} of view.visibleRanges) {
    syntaxTree(state).iterate({from, to, enter: no => {
      if (noBloco(no.from, no.to)) return false
      const nome = no.name
      let m
      if ((m = titulo.exec(nome))) { linha(no.from, "cm-t" + m[1]); return }
      if ((m = setext.exec(nome))) {
        const primeira = doc.lineAt(no.from), sublinhado = doc.lineAt(no.to)
        for (let n = primeira.number; n < sublinhado.number; n++) linha(doc.line(n).from, "cm-t" + m[1])
        if (!naLinha(sublinhado.from)) esconder(sublinhado.from, sublinhado.to)
        return
      }
      switch (nome) {
        case "HeaderMark": {
          const pai = no.node.parent
          if (!pai || !titulo.test(pai.name) || naLinha(no.from)) return
          let fim = no.to
          if (doc.sliceString(fim, fim + 1) === " ") fim++
          esconder(no.from, fim)
          return
        }
        case "EmphasisMark": case "StrikethroughMark": {
          const pai = no.node.parent
          if (pai && !dentro(pai.from, pai.to)) esconder(no.from, no.to)
          return
        }
        case "CodeMark": {
          const pai = no.node.parent
          if (pai && pai.name === "InlineCode" && !dentro(pai.from, pai.to)) esconder(no.from, no.to)
          return
        }
        case "FencedCode": {
          for (let n = doc.lineAt(no.from).number; n <= doc.lineAt(no.to).number; n++) linha(doc.line(n).from, "cm-bloco-codigo")
          return false
        }
        case "QuoteMark": {
          linha(no.from, "cm-citacao")
          if (naLinha(no.from)) return
          let fim = no.to
          if (doc.sliceString(fim, fim + 1) === " ") fim++
          esconder(no.from, fim)
          return
        }
        case "ListMark": {
          const texto = doc.sliceString(no.from, no.to)
          if (/^[-*+]$/.test(texto) && !naLinha(no.from)) {
            const tarefa = doc.sliceString(no.to, no.to + 4)
            if (!/^ \[[ xX]\]/.test(tarefa)) deco.push(Decoration.replace({widget: new Bolinha()}).range(no.from, no.to))
            else esconder(no.from, no.to + 1)
          }
          return
        }
        case "TaskMarker": {
          if (dentro(no.from, no.to)) return
          const marcada = /x/i.test(doc.sliceString(no.from, no.to))
          deco.push(Decoration.replace({widget: new Caixa(marcada)}).range(no.from, no.to))
          if (marcada) deco.push(Decoration.mark({class: "cm-feita"}).range(no.to, doc.lineAt(no.to).to))
          return
        }
        case "HorizontalRule": {
          if (!naLinha(no.from)) deco.push(Decoration.replace({widget: new Regua()}).range(no.from, no.to))
          return
        }
        case "Link": {
          if (dentro(no.from, no.to)) return
          const marcas = []
          let url = null
          for (let c = no.node.firstChild; c; c = c.nextSibling) {
            if (c.name === "LinkMark") marcas.push(c)
            if (c.name === "URL") url = c
          }
          if (marcas.length < 2 || !url) return
          const textoDe = marcas[0].to, textoAte = marcas[1].from
          esconder(no.from, textoDe)
          // O texto do link pode dizer uma coisa e o endereço outra: a dica mostra para onde vai.
          const href = doc.sliceString(url.from, url.to)
          deco.push(Decoration.mark({class: "cm-link", attributes: {"data-href": href, title: href}}).range(textoDe, textoAte))
          esconder(textoAte, no.to)
          return false
        }
        case "Image": {
          if (dentro(no.from, no.to)) return false
          const url = no.node.getChild("URL")
          if (!url) return false
          const alvo = doc.sliceString(url.from, url.to)
          // Imagem da web não carrega: nada do editor passa pela rede. Fica o texto do link.
          if (/^https?:/i.test(alvo) || !imagens.test(alvo)) return false
          deco.push(Decoration.replace({widget: new Imagem(alvo)}).range(no.from, no.to))
          return false
        }
      }
    }})

    // [[links]], ![[anexos]] e #etiquetas, linha por linha no que está na tela.
    let pos = from
    while (pos <= to) {
      const l = doc.lineAt(pos)
      if (!noBloco(l.from, l.to)) {
        const arvore = syntaxTree(state)
        const emCodigo = p => {
          for (let n = arvore.resolveInner(p, 1); n; n = n.parent) if (codigo.has(n.name)) return true
          return false
        }
        const reLink = /(!?)\[\[([^\[\]\n]+?)\]\]/g
        let m
        while ((m = reLink.exec(l.text))) {
          const de = l.from + m.index, ate = de + m[0].length
          if (emCodigo(de + m[1].length)) continue
          const interno = m[2]
          const barra = interno.indexOf("|")
          const alvoCompleto = barra >= 0 ? interno.slice(0, barra) : interno
          const alvo = alvoCompleto.split("#")[0].split("^")[0]
          if (m[1] && imagens.test(alvo)) {
            if (!dentro(de, ate)) deco.push(Decoration.replace({widget: new Imagem(alvo)}).range(de, ate))
            continue
          }
          if (dentro(de, ate)) {
            deco.push(Decoration.mark({class: "cm-link-cru"}).range(de, ate))
            continue
          }
          const abre = de + m[1].length + 2
          const textoDe = barra >= 0 ? abre + barra + 1 : abre
          const textoAte = ate - 2
          esconder(de, textoDe)
          const classe = existe(alvo) ? "cm-link-interno" : "cm-link-interno cm-link-quebrado"
          if (textoAte > textoDe) deco.push(Decoration.mark({class: classe, attributes: {"data-alvo": alvo}}).range(textoDe, textoAte))
          esconder(textoAte, ate)
        }
        const reTag = /(^|\s)(#[\p{L}\p{N}_\-/]+)/gu
        while ((m = reTag.exec(l.text))) {
          const de = l.from + m.index + m[1].length
          if (/^#+$/.test(m[2]) || emCodigo(de)) continue
          deco.push(Decoration.mark({class: "cm-tag"}).range(de, de + m[2].length))
        }
      }
      pos = l.to + 1
    }
  }
  return Decoration.set(deco, true)
}

export const previa = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = montar(view) }
  update(u) {
    if (u.docChanged || u.viewportChanged || u.selectionSet || syntaxTree(u.startState) !== syntaxTree(u.state)
        || u.transactions.some(tr => tr.effects.some(e => e.is(notasMudaram)))) this.decorations = montar(u.view)
  }
}, {decorations: v => v.decorations})
