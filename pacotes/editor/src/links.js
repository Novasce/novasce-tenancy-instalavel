// OS [[LINKS]]: o [[ abre a lista das notas do espaço; ↵ liga, ⇧↵ cria a nota com o que você
// digitou, esc fecha. Clicar num link avisa o app, que decide o que abre; aqui nada navega.
import {EditorView, keymap} from "@codemirror/view"
import {Prec} from "@codemirror/state"
import {autocompletion, completionStatus} from "@codemirror/autocomplete"
import {ponte, notas} from "./ponte.js"

function dobrar(s) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}

function fonteDeLinks(ctx) {
  const antes = ctx.matchBefore(/\[\[[^\[\]\n|]*/)
  if (!antes) return null
  const termo = dobrar(antes.text.slice(2))
  const achadas = notas.lista
    .filter(n => !termo || dobrar(n.nome).includes(termo) || dobrar(n.caminho).includes(termo))
    .sort((a, b) => (dobrar(a.nome).startsWith(termo) ? 0 : 1) - (dobrar(b.nome).startsWith(termo) ? 0 : 1))
    .slice(0, 40)
  return {
    from: antes.from + 2,
    filter: false,
    options: achadas.map(n => ({
      label: n.nome,
      detail: n.pasta || "",
      apply: (view, _c, de, ate) => {
        const fecha = view.state.doc.sliceString(ate, ate + 2) === "]]" ? 2 : 0
        view.dispatch({changes: {from: de, to: ate + fecha, insert: n.nome + "]]"}, selection: {anchor: de + n.nome.length + 2}})
      },
    })),
  }
}

// ⇧↵ com a lista aberta: cria a nota com o nome digitado e fecha o link.
function criarComONome(view) {
  if (completionStatus(view.state) !== "active") return false
  const pos = view.state.selection.main.head
  const antes = /\[\[([^\[\]\n|]*)$/.exec(view.state.doc.sliceString(Math.max(0, pos - 200), pos))
  const nome = antes ? antes[1].trim() : ""
  if (!nome) return false
  view.dispatch({changes: {from: pos, insert: "]]"}, selection: {anchor: pos + 2}})
  ponte({tipo: "criar", nome})
  return true
}

export const links = [
  autocompletion({override: [fonteDeLinks], icons: false, closeOnBlur: true}),
  Prec.highest(keymap.of([{key: "Shift-Enter", run: criarComONome}])),
  EditorView.domEventHandlers({
    mousedown(e) {
      if (e.button !== 0) return false
      const interno = e.target.closest && e.target.closest("[data-alvo]")
      if (interno) {
        e.preventDefault()
        ponte({tipo: "link", alvo: interno.getAttribute("data-alvo")})
        return true
      }
      const web = e.target.closest && e.target.closest("[data-href]")
      if (web) {
        e.preventDefault()
        ponte({tipo: "url", href: web.getAttribute("data-href")})
        return true
      }
      return false
    },
  }),
]
