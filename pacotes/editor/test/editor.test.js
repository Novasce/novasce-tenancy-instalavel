import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { criarEditor, desenharVisao, DICA_DO_CADEADO, NO_MAXIMO_MS, PAUSA_MS, RASCUNHO_MS } from "../src/editor.js";

// O jsdom não mede texto: o CodeMirror só precisa que a pergunta tenha resposta.
Range.prototype.getClientRects = () => [];
Range.prototype.getBoundingClientRect = () => new DOMRect();

let avisos, editor;
beforeEach(() => {
  avisos = [];
  editor = criarEditor((a) => avisos.push(a));
  editor.mostrarEm(document.body);
});
afterEach(() => {
  editor.fechar();
  vi.useRealTimers();
});
const dos = (tipo) => avisos.filter((a) => a.tipo === tipo);
const achar = (s) => editor.elemento.querySelector(s);
const apertar = (e, botao = 0) => e.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: botao }));
/** Escreve no fim, como uma tecla. */
const escrever = async (texto) => {
  const { EditorView } = await import("@codemirror/view");
  const view = EditorView.findFromDOM(editor.elemento.querySelector(".cm-editor"));
  view.dispatch({ changes: { from: view.state.doc.length, insert: texto }, userEvent: "input.type" });
};

const HOSTIL = `linha com o cursor

<script>window.invadiu = 1</script>
<img src="https://exemplo.invalid/a.png" onerror="window.invadiu = 1">
<iframe src="https://exemplo.invalid/"></iframe>
<a href="javascript:window.invadiu=1">clique</a>

![rastro](https://exemplo.invalid/pixel.png)
![local](Anexos/foto.png)
![[Anexos/planta.svg]]
[parece a loja](https://outra.exemplo.invalid/x)
[código](javascript:window.invadiu=1)
[[<img src=x onerror="window.invadiu=1">]]
[[Plano|<b>negrito</b>]]
#<svg/onload=window.invadiu=1>

\`\`\`tenancy
tipo: <img src=x onerror="window.invadiu=1">
__proto__
\`\`\`

<!-- jarvis:briefing -->
<style>body{display:none}</style>
<!-- /jarvis:briefing -->
`;

describe("a nota é texto de qualquer origem", () => {
  it("nada de dentro dela vira elemento que executa, carrega ou navega", async () => {
    const pediu = vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.reject(new Error("rede")));
    editor.abrir(HOSTIL);
    await new Promise((r) => setTimeout(r, 30));
    // O CodeMirror põe um <img> vazio, sem endereço, dos lados de um desenho.
    const vivos = [...editor.elemento.querySelectorAll("script, img, iframe, a, object, embed, svg, video, audio, link, form, [src], [href], [srcset], [onerror], [onload]")];
    expect(vivos.filter((e) => !(e.className === "cm-widgetBuffer" && e.getAttributeNames().every((a) => ["class", "aria-hidden"].includes(a)))).map((e) => e.outerHTML)).toEqual([]);
    expect([...editor.elemento.querySelectorAll("style")].some((s) => s.textContent.includes("display:none"))).toBe(false);
    expect(window.invadiu).toBeUndefined();
    expect(pediu).not.toHaveBeenCalled();
    expect(editor.elemento.textContent).toContain("<script>window.invadiu = 1</script>");
    expect(dos("url")).toEqual([]);
    expect(dos("link")).toEqual([]);
    expect(dos("erro")).toEqual([]);
    // O texto fica como veio.
    expect(editor.texto()).toBe(HOSTIL);
    pediu.mockRestore();
  });

  it("o link só avisa no clique, com o endereço cru, e a dica diz para onde vai", () => {
    editor.abrir("cursor\n\n[parece a loja](https://outra.exemplo.invalid/x) e [[Plano|o plano]]");
    const web = achar("[data-href]");
    expect(web.textContent).toBe("parece a loja");
    expect(web.title).toBe("https://outra.exemplo.invalid/x");
    apertar(web, 2);
    apertar(web, 1);
    expect(dos("url")).toEqual([]);
    apertar(web);
    expect(dos("url")).toEqual([{ tipo: "url", href: "https://outra.exemplo.invalid/x" }]);
    apertar(achar("[data-alvo]"));
    expect(dos("link")).toEqual([{ tipo: "link", alvo: "Plano" }]);
  });

  it("a imagem de dentro aparece pelo nome, sem carregar; a da web fica em texto", () => {
    editor.abrir("cursor\n\n![[Anexos/planta.svg]]\n\n![x](https://exemplo.invalid/a.png)");
    expect(achar(".nv-imagem").textContent).toBe("Imagem: Anexos/planta.svg");
    expect(editor.elemento.textContent).toContain("https://exemplo.invalid/a.png");
  });
});

describe("escrever", () => {
  it("avisa na primeira tecla, manda o texto na pausa, e o que não mudou não sai", async () => {
    vi.useFakeTimers();
    editor.abrir("a");
    await escrever("b");
    await escrever("c");
    expect(avisos).toEqual([{ tipo: "mexeu" }]);
    vi.advanceTimersByTime(PAUSA_MS);
    expect(dos("mudou")).toEqual([{ tipo: "mudou", texto: "abc" }]);
    vi.advanceTimersByTime(5000);
    expect(dos("mudou").length).toBe(1);
  });

  it("trocar o texto por fora não conta como tecla", () => {
    vi.useFakeTimers();
    editor.abrir("a");
    editor.trocar("abc");
    vi.advanceTimersByTime(5000);
    expect(avisos).toEqual([]);
  });

  it("quem não para de digitar também é gravado", async () => {
    vi.useFakeTimers();
    editor.abrir("");
    for (let i = 0; i < 12; i++) {
      await escrever("x");
      vi.advanceTimersByTime(PAUSA_MS - 100);
    }
    expect(dos("mudou").length).toBeGreaterThanOrEqual(1);
    expect(NO_MAXIMO_MS).toBe(2000);
  });

  it("quem não para de digitar pede a cópia do rascunho a cada 200 ms, e quem envia não pede", async () => {
    vi.useFakeTimers();
    editor.abrir("");
    for (let i = 0; i < 10; i++) {
      await escrever("x");
      vi.advanceTimersByTime(100);
    }
    expect(dos("rascunho").length).toBe(5);
    vi.advanceTimersByTime(5000);
    expect(dos("rascunho").length).toBe(5);
    expect(avisos.at(-1).tipo).toBe("mudou");
    editor.trocar("de fora");
    vi.advanceTimersByTime(5000);
    expect([dos("rascunho").length, RASCUNHO_MS]).toEqual([5, 200]);
  });

  it("a troca de fora não volta como mudança da pessoa", async () => {
    vi.useFakeTimers();
    editor.abrir("um\ndois\ntrês");
    editor.trocar("um\nDOIS\ntrês");
    vi.advanceTimersByTime(5000);
    expect(editor.texto()).toBe("um\nDOIS\ntrês");
    expect(dos("mudou")).toEqual([]);
  });

  it("a caixa marca no arquivo; só para ler, não", () => {
    editor.abrir("cursor\n\n- [ ] prova da capa");
    apertar(achar(".nv-caixa"));
    expect(editor.texto()).toContain("- [x] prova da capa");
    editor.abrir("cursor\n\n- [ ] prova da capa", true);
    apertar(achar(".nv-caixa"));
    expect(editor.texto()).toContain("- [ ] prova da capa");
  });

  it("acento decomposto e emoji ficam como estavam", () => {
    const t = "Cafe\u0301 e Café 👩‍👧\n";
    editor.abrir(t);
    expect(editor.texto()).toBe(t);
  });
});

describe("o desenho", () => {
  it("o link que não existe aparece quebrado até a nota nascer, com o nome em qualquer forma", () => {
    editor.notas([]);
    editor.abrir("cursor\n\n[[Reunião]]");
    expect(achar(".cm-link-quebrado")).not.toBeNull();
    editor.notas([{ nome: "Reunia\u0303o", caminho: "Reunia\u0303o.md" }]);
    expect(achar(".cm-link-quebrado")).toBeNull();
    expect(achar(".cm-link-interno")).not.toBeNull();
  });

  it("a visão viva pede os dados uma vez e aceita a resposta", async () => {
    editor.abrir("cursor\n\n```tenancy\ntipo: cartoes\n```\n");
    await Promise.resolve();
    expect(dos("pedirVisao")).toEqual([{ tipo: "pedirVisao", chave: "tipo: cartoes", parametros: "tipo: cartoes" }]);
    editor.visoes([["tipo: cartoes", { estado: "vazio", recado: "Ainda não abre aqui." }]]);
    expect(achar(".nv-visao").textContent).toContain("Ainda não abre aqui.");
  });

  it("a tarefa restrita conserva o cadeado, e a linha comum guarda o lugar dele", () => {
    const item = { id: "1", titulo: "Capa", cartao: true };
    const v = desenharVisao("k", { estado: "conteudo", grupos: [{ titulo: "Fazendo", itens: [{ ...item, restrita: true }, item] }] });
    const [com, sem] = v.querySelectorAll(".nv-cadeado");
    expect(com.getAttribute("aria-label")).toBe(DICA_DO_CADEADO);
    expect(com.querySelector("svg")).not.toBeNull();
    expect(sem.childNodes.length).toBe(0);
    expect(v.textContent).not.toMatch(/[·—]/);
  });

  it("o bloco da IA diz o nome que a pessoa deu, como texto", () => {
    editor.abrir("cursor\n\n<!-- jarvis:briefing -->\nOi\n<!-- /jarvis:briefing -->\n");
    expect(achar(".nv-jarvis-cabeca").textContent).toBe("SUA IA: O BRIEFING DO DIA");
    editor.ia({ nome: "<b>Rosa</b>", noComeco: "A Rosa" });
    expect(achar(".nv-jarvis-cabeca").textContent).toBe("<B>ROSA</B>: O BRIEFING DO DIA");
    expect(achar(".nv-jarvis-pe").textContent).toBe("A Rosa escreve só neste bloco.");
    editor.ia({});
  });
});
