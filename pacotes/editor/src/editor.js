// O EDITOR DAS NOTAS: CodeMirror 6, o mesmo do app do Mac. O app chama os métodos do que
// `criarEditor` devolve; o editor responde pela ponte. O texto vai inteiro a cada pausa de 350 ms
// (ou a cada 2 s de quem não para) e quando o editor perde o foco: quem grava o arquivo é o app.
//
// A nota é texto de qualquer origem. Tudo o que se desenha entra por `textContent`: HTML de dentro
// dela aparece como texto, nenhum endereço carrega sozinho e clicar só avisa o app.
import {EditorView, keymap, drawSelection, dropCursor, highlightSpecialChars} from "@codemirror/view"
import {Compartment, EditorState} from "@codemirror/state"
import {defaultKeymap, history, historyKeymap, indentWithTab} from "@codemirror/commands"
import {markdown, markdownLanguage} from "@codemirror/lang-markdown"
import {syntaxHighlighting, HighlightStyle} from "@codemirror/language"
import {searchKeymap, highlightSelectionMatches} from "@codemirror/search"
import {tags as t} from "@lezer/highlight"
import {ponte, ligar, definirNotas, visoes, visoesMudaram, notasMudaram, ia} from "./ponte.js"
import {blocos, acharBlocos} from "./blocos.js"
import {previa} from "./previa.js"
import {links} from "./links.js"

export {desenharVisao, DICA_DO_CADEADO} from "./visoes.js"

export const PAUSA_MS = 350
export const NO_MAXIMO_MS = 2000
// De quanto em quanto tempo quem digita sem parar pede a cópia do rascunho.
export const RASCUNHO_MS = 200

const realce = HighlightStyle.define([
  {tag: t.heading, fontWeight: "650"},
  {tag: t.strong, fontWeight: "650"},
  {tag: t.emphasis, fontStyle: "italic"},
  {tag: t.strikethrough, textDecoration: "line-through"},
  {tag: t.monospace, fontFamily: "var(--nv-mono)", fontSize: "0.9em"},
  {tag: [t.processingInstruction, t.meta], color: "var(--nv-sutil)"},
  {tag: t.quote, color: "var(--nv-cinza)"},
])

// O que o CodeMirror escreve na tela, em português.
const frases = EditorState.phrases.of({
  "Find": "Achar", "Replace": "Trocar por", "next": "próxima", "previous": "anterior", "all": "todas",
  "match case": "maiúsculas", "by word": "palavra inteira", "regexp": "expressão", "replace": "trocar",
  "replace all": "trocar todas", "close": "fechar", "current match": "esta", "on line": "na linha",
  "replaced match on line $": "trocada na linha $", "replaced $ matches": "$ trocadas",
  "Go to line": "Ir para a linha", "go": "ir", "Completions": "Notas", "Control character": "Caractere de controle",
  "Selection deleted": "Seleção apagada",
})

export function criarEditor(ouvir) {
  ligar(ouvir)
  let pausa = null
  let rascunho = null
  // Quando chegou a primeira tecla que o app ainda não tem.
  let desde = 0
  let ultimoEnviado = ""
  const leitura = new Compartment()

  function enviar(view) {
    const mexeu = desde > 0
    esquecerOsRelogios()
    desde = 0
    const texto = view.state.doc.toString()
    if (texto === ultimoEnviado && !mexeu) return
    ultimoEnviado = texto
    ponte({tipo: "mudou", texto})
  }

  function esquecerOsRelogios() {
    clearTimeout(pausa)
    clearTimeout(rascunho)
    pausa = rascunho = null
  }

  function esquecerAPausa(texto) {
    esquecerOsRelogios()
    desde = 0
    ultimoEnviado = texto
  }

  const extensoes = [
    highlightSpecialChars(),
    history(),
    drawSelection(),
    dropCursor(),
    EditorView.lineWrapping,
    markdown({base: markdownLanguage}),
    syntaxHighlighting(realce),
    highlightSelectionMatches(),
    frases,
    blocos,
    previa,
    links,
    keymap.of([{key: "Mod-s", run: v => { enviar(v); return true }}, ...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
    // O CodeMirror desliga o plugin que quebra e segue: sem isto a prévia some calada.
    EditorView.exceptionSink.of(e => ponte({tipo: "erro", texto: String((e && e.stack) || e).slice(0, 2000)})),
    // A faixa que avisa fica por cima do pé: o cursor para antes dela.
    EditorView.scrollMargins.of(() => ({bottom: 96})),
    EditorView.contentAttributes.of({"aria-label": "Texto da nota"}),
    EditorView.updateListener.of(u => {
      if (u.docChanged) {
        const agora = Date.now()
        if (!desde) { desde = agora; ponte({tipo: "mexeu"}) }
        clearTimeout(pausa)
        pausa = setTimeout(() => enviar(u.view), Math.max(0, Math.min(PAUSA_MS, desde + NO_MAXIMO_MS - agora)))
        // Sem o texto: quem copia pega o de agora com `texto()`.
        rascunho ??= setTimeout(() => { rascunho = null; ponte({tipo: "rascunho"}) }, RASCUNHO_MS)
      }
      if (u.focusChanged && !u.view.hasFocus && pausa) enviar(u.view)
    }),
  ]

  // O cursor nasce no começo do corpo: depois das propriedades, que assim aparecem desenhadas.
  function estado(texto, soLeitura) {
    const extensions = [extensoes, leitura.of(EditorState.readOnly.of(soLeitura))]
    const s = EditorState.create({doc: texto, extensions})
    const p = acharBlocos(s.doc).find(b => b.tipo === "propriedades")
    if (!p) return s
    const ancora = p.ultima < s.doc.lines ? s.doc.line(p.ultima + 1).from : s.doc.length
    return EditorState.create({doc: texto, extensions, selection: {anchor: ancora}})
  }

  const elemento = document.createElement("div")
  elemento.className = "editor-das-notas"
  const view = new EditorView({state: estado("", true), parent: elemento})
  let rolagem = 0
  view.scrollDOM.addEventListener("scroll", () => { if (elemento.isConnected) rolagem = view.scrollDOM.scrollTop })

  return {
    elemento,
    // Fora da página o navegador zera a rolagem: ao voltar, ela é posta onde estava.
    mostrarEm(casa) {
      const onde = rolagem
      casa.appendChild(elemento)
      view.requestMeasure()
      view.scrollDOM.scrollTop = onde
    },
    // O nome que a pessoa deu à IA: o bloco dela redesenha com ele.
    ia({nome, noComeco}) {
      ia.nome = nome || "Sua IA"
      ia.noComeco = noComeco || "A sua IA"
      view.dispatch({effects: visoesMudaram.of(null)})
    },
    // Abre uma nota: texto novo, histórico novo, cursor no começo do corpo.
    abrir(texto, soLeitura = false) {
      visoes.pedidas.clear()
      view.setState(estado(texto, soLeitura))
      esquecerAPausa(view.state.doc.toString())
      view.scrollDOM.scrollTop = 0
    },
    // O arquivo mudou fora do editor e nada ficou por gravar: troca só o trecho diferente, para o
    // cursor e o desfazer ficarem onde estavam.
    trocar(texto) {
      const atual = view.state.doc.toString()
      if (atual !== texto) {
        let a = 0
        while (a < atual.length && a < texto.length && atual[a] === texto[a]) a++
        let b = 0
        while (b < atual.length - a && b < texto.length - a && atual[atual.length - 1 - b] === texto[texto.length - 1 - b]) b++
        // Não é tecla da pessoa: não avisa que mexeu.
        desde = Date.now()
        view.dispatch({changes: {from: a, to: atual.length - b, insert: texto.slice(a, texto.length - b)}})
      }
      esquecerAPausa(texto)
    },
    soLeitura(sim) { view.dispatch({effects: leitura.reconfigure(EditorState.readOnly.of(sim))}) },
    notas(lista) {
      definirNotas(lista)
      view.dispatch({effects: notasMudaram.of(null)})
    },
    // Os dados das visões, pela chave. Chave com null volta ao esqueleto e é pedida de novo.
    visoes(pares) {
      for (const [chave, modelo] of pares) {
        if (modelo) visoes.modelos[chave] = modelo
        else { delete visoes.modelos[chave]; visoes.pedidas.delete(chave) }
        visoes.versoes[chave] = (visoes.versoes[chave] || 0) + 1
      }
      view.dispatch({effects: visoesMudaram.of(null)})
    },
    // O texto de agora, com a tecla que ainda não foi enviada.
    texto: () => view.state.doc.toString(),
    focar() { view.focus() },
    // Leva o cursor a uma linha (1 é a primeira).
    irPara(linha) {
      const n = Math.max(1, Math.min(view.state.doc.lines, linha))
      view.dispatch({selection: {anchor: view.state.doc.line(n).from}, effects: EditorView.scrollIntoView(view.state.doc.line(n).from, {y: "center"})})
    },
    // Para a prova: digita n letras no meio da nota e mede cada uma até a pintura.
    async medir(n) {
      const meio = Math.floor(view.state.doc.length / 2)
      view.dispatch({selection: {anchor: meio}, scrollIntoView: true})
      view.focus()
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
      const letras = "abcdefghijklmnopqrstuvwxyzáéíóúãõç "
      const tempos = []
      let pos = meio
      for (let i = 0; i < n; i++) {
        const ch = i % 60 === 59 ? "\n" : letras[i % letras.length]
        const a = performance.now()
        view.dispatch({changes: {from: pos, insert: ch}, selection: {anchor: pos + 1}, userEvent: "input.type", scrollIntoView: true})
        // O quadro seguinte desenha; o setTimeout(0) dentro dele roda depois da pintura.
        await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)))
        tempos.push(performance.now() - a)
        pos += 1
      }
      tempos.sort((x, y) => x - y)
      const p = q => tempos[Math.min(tempos.length - 1, Math.floor(q * tempos.length))]
      return {p50: p(0.5), p95: p(0.95), max: tempos[tempos.length - 1]}
    },
    fechar() {
      esquecerOsRelogios()
      view.destroy()
      elemento.remove()
    },
  }
}
