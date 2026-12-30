// A VISÃO VIVA DENTRO DA NOTA: o bloco ```tenancy vira um cartão desenhado com os dados que o app
// manda. O que mostrar e que ações oferecer se decide no app, pelo papel; aqui só se desenha e se
// avisa o clique.
import {WidgetType} from "@codemirror/view"
import {ponte, visoes, pedirVisao} from "./ponte.js"

function el(tag, classe, texto) {
  const e = document.createElement(tag)
  if (classe) e.className = classe
  if (texto != null) e.textContent = texto
  return e
}

function botao(acao, chave, item) {
  const b = el("button", acao.principal ? "nv-botao nv-cheio" : "nv-botao", acao.rotulo)
  b.addEventListener("mousedown", e => e.preventDefault())
  b.addEventListener("click", e => {
    e.preventDefault()
    ponte({tipo: "visao", chave, acao: acao.id, item: item ? item.id : null})
  })
  return b
}

// O título de um cartão: clicar abre a página dele, no app; o resto do bloco segue abrindo
// o texto do bloco.
function tituloDoCartao(item, chave) {
  const b = el("button", "nv-item-titulo nv-titulo-botao", item.titulo)
  b.title = "Abrir o cartão"
  b.addEventListener("mousedown", e => e.preventDefault())
  b.addEventListener("click", e => {
    e.preventDefault()
    ponte({tipo: "visao", chave, acao: "abrir", item: item.id})
  })
  return b
}

// O cadeado da tarefa restrita, com a mesma dica das outras telas. O lugar existe em toda linha de
// cartão: virar restrita não anda nada.
export const DICA_DO_CADEADO = "Só quem foi escolhido vê esta tarefa"
const SVG = "http://www.w3.org/2000/svg"

function cadeado(restrita) {
  const lugar = el("span", "nv-cadeado")
  if (!restrita) return lugar
  lugar.title = DICA_DO_CADEADO
  lugar.setAttribute("role", "img")
  lugar.setAttribute("aria-label", DICA_DO_CADEADO)
  const svg = document.createElementNS(SVG, "svg")
  svg.setAttribute("viewBox", "0 0 16 16")
  svg.setAttribute("aria-hidden", "true")
  const p = document.createElementNS(SVG, "path")
  p.setAttribute("fill", "currentColor")
  p.setAttribute("d", "M4 7V5a4 4 0 1 1 8 0v2h.5A1.5 1.5 0 0 1 14 8.5v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 14.5v-6A1.5 1.5 0 0 1 3.5 7H4zm2 0h4V5a2 2 0 1 0-4 0v2z")
  svg.append(p)
  lugar.append(svg)
  return lugar
}

// Desenha o modelo. Sem modelo, o esqueleto parado da primeira leitura.
export function desenharVisao(chave, modelo) {
  const raiz = el("div", "nv-visao")
  const cabeca = el("div", "nv-visao-cabeca")
  cabeca.append(el("span", "nv-rotulo", "VISÃO VIVA DO TENANCY"))
  if (modelo && modelo.fonte) cabeca.append(el("span", "nv-fonte", modelo.fonte))
  cabeca.append(el("span", "nv-espaco"))
  if (modelo && modelo.atualizado) cabeca.append(el("span", "nv-atualizado", modelo.atualizado))
  raiz.append(cabeca)

  if (!modelo || modelo.estado === "carregando") {
    const esqueleto = el("div", "nv-esqueleto")
    for (let i = 0; i < 3; i++) esqueleto.append(el("div", "nv-esqueleto-linha"))
    raiz.append(esqueleto)
    return raiz
  }

  if (modelo.titulo) raiz.append(el("div", "nv-titulo", modelo.titulo))

  if (modelo.estado !== "conteudo") {
    const caixa = el("div", "nv-estado nv-estado-" + modelo.estado)
    caixa.append(el("div", "nv-estado-texto", modelo.recado || ""))
    if (modelo.acaoDoEstado) caixa.append(botao(modelo.acaoDoEstado, chave, null))
    raiz.append(caixa)
  }

  if (modelo.numeros && modelo.numeros.length) {
    const linha = el("div", "nv-numeros")
    for (const n of modelo.numeros) {
      const c = el("div", "nv-numero")
      c.append(el("div", "nv-numero-valor", n.valor), el("div", "nv-numero-rotulo", n.rotulo))
      linha.append(c)
    }
    raiz.append(linha)
  }

  for (const g of modelo.grupos || []) {
    const grupo = el("div", "nv-grupo")
    grupo.append(el("div", "nv-grupo-titulo", g.titulo + ": " + g.itens.length))
    for (const item of g.itens) {
      // O texto e o estado em cima, os botões embaixo: lado a lado, cortavam os dois.
      const linha = el("div", "nv-item")
      const topo = el("div", "nv-item-topo")
      const texto = el("div", "nv-item-texto")
      texto.append(item.cartao ? tituloDoCartao(item, chave) : el("div", "nv-item-titulo", item.titulo))
      // O clique direito no cartão traz o menu dele, o mesmo da lista e da barra de menus.
      if (item.cartao) {
        linha.addEventListener("contextmenu", e => {
          e.preventDefault()
          ponte({tipo: "menu", chave, item: item.id, x: e.clientX, y: e.clientY})
        })
      }
      if (item.meta) texto.append(el("div", "nv-item-meta", item.meta))
      topo.append(texto)
      if (item.cartao) topo.append(cadeado(item.restrita === true))
      if (item.estado) topo.append(el("span", "nv-chip nv-tom-" + (item.tom || "cinza"), item.estado))
      linha.append(topo)
      if (item.acoes && item.acoes.length) {
        const acoes = el("div", "nv-item-acoes")
        for (const a of item.acoes) acoes.append(botao(a, chave, item))
        linha.append(acoes)
      }
      grupo.append(linha)
    }
    raiz.append(grupo)
  }

  if ((modelo.acoes && modelo.acoes.length) || modelo.rodape) {
    const pe = el("div", "nv-pe")
    for (const a of modelo.acoes || []) pe.append(botao(a, chave, null))
    if (modelo.rodape) pe.append(el("span", "nv-rodape", modelo.rodape))
    raiz.append(pe)
  }
  return raiz
}

export class VisaoWidget extends WidgetType {
  constructor(chave, parametros) {
    super()
    this.chave = chave
    this.parametros = parametros
    this.versao = visoes.versoes[chave] || 0
  }
  eq(outro) { return outro.chave === this.chave && outro.versao === this.versao }
  toDOM(view) {
    const modelo = visoes.modelos[this.chave]
    if (!modelo) pedirVisao(this.chave, this.parametros)
    const dom = desenharVisao(this.chave, modelo)
    // Clicar fora dos botões abre o bloco em texto, para mudar o que ele mostra.
    dom.addEventListener("mousedown", e => {
      if (e.target.closest("button")) return
      e.preventDefault()
      const pos = view.posAtDOM(dom)
      view.dispatch({selection: {anchor: Math.min(view.state.doc.length, pos + "```tenancy\n".length)}})
      view.focus()
    })
    return dom
  }
  ignoreEvent() { return true }
}
