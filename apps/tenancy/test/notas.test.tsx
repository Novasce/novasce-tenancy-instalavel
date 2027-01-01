// @vitest-environment jsdom
import { act } from "react";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { BRAIN, maoDeEnsaio, type MaoDeEnsaio, type OpcoesDoEnsaio } from "../src/mao/ensaio";
import { CARA, criarHeadless, montar, type Montado } from "./montar";

// O jsdom não mede texto: o CodeMirror só precisa que a pergunta tenha resposta.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const AS_14 = Date.parse("2026-10-28T14:05:00-03:00");
let m: Montado;
let mao: MaoDeEnsaio;
afterEach(() => m?.desmontar());

async function abrirNotas(o: OpcoesDoEnsaio = {}, preparar: (m: MaoDeEnsaio) => void = () => {}) {
  mao = maoDeEnsaio(o);
  preparar(mao);
  const bancada = new Bancada(mao, () => AS_14, undefined, async () => {});
  m = await montar(<App mao={mao} bancada={bancada} preferencias={preferenciasNaMemoria(CARA)} criarTerminal={criarHeadless} semRelogio online={() => true} abrirJanelaDosAgentes={async () => {}} />);
  await m.clicar("Notas");
}
const no = (c: string) => mao.ensaio.arquivos.ler(`${BRAIN}/${c}`);
const linhas = () => [...m.raiz.querySelectorAll('[role="treeitem"]')].map((l) => l.querySelector(".uma-linha")!.textContent);
const linha = async (nome: string) => {
  const l = [...m.raiz.querySelectorAll<HTMLElement>('[role="treeitem"]')].find((x) => x.querySelector(".uma-linha")!.textContent === nome);
  if (!l) throw new Error(`sem a linha ${nome}; há: ${linhas().join(" | ")}`);
  await act(async () => l.click());
  await m.esperar();
};
const regiao = (r: string) => m.raiz.querySelector<HTMLElement>(`[data-regiao="${r}"]`);
const view = () => EditorView.findFromDOM(m.raiz.querySelector<HTMLElement>(".cm-editor")!)!;
const texto = () => view().state.doc.toString();
const abrir = async (...caminho: string[]) => {
  for (const c of caminho) await linha(c);
  await m.ate("o editor abrir", () => m.raiz.querySelector(".notas-editor .cm-editor"));
};
const escrever = async (t: string) => {
  await act(async () => view().dispatch({ changes: { from: view().state.doc.length, insert: t }, userEvent: "input.type" }));
};
const gravada = () => m.ate("gravar", () => regiao("situacao")?.textContent === "Gravada");
const conferir = async () => {
  await act(async () => void window.dispatchEvent(new Event("focus")));
  await m.esperar();
};
const campo = (rotulo: string) => m.raiz.querySelector<HTMLInputElement>(`[aria-label="${rotulo}"]`) ?? [...m.raiz.querySelectorAll("label")].find((l) => l.textContent?.startsWith(rotulo))!.querySelector("input")!;
const naFolha = async (nome: string) => {
  const b = [...regiao("folha-do-lugar")!.querySelectorAll("button")].find((x) => x.textContent === nome)!;
  await act(async () => b.click());
  await m.esperar();
};

describe("a árvore e a busca", () => {
  it("mostra o Pessoal aberto, sem os repositórios, e abre a nota pela pasta", async () => {
    await abrirNotas();
    expect(linhas()).toEqual(["Pessoal", "continuar", "Diário", "envios", "Ideias", "Oficina", "CLAUDE"]);
    expect(m.textos()).toContain("Nenhuma nota aberta");
    await abrir("Ideias", "Vitrine de novembro");
    expect(texto()).toContain("# Vitrine de novembro");
    expect(regiao("situacao")!.textContent).toBe("Gravada");
    expect(regiao("topo-da-nota")!.textContent).toContain("Pessoal / Ideias / Vitrine de novembro");
    expect(m.raiz.querySelector('[aria-selected="true"]')!.textContent).toContain("Vitrine de novembro");
  });

  it("procura no nome sem acento e no texto, e abre na linha", async () => {
    await abrirNotas();
    await m.digitar(campo("Procurar nas notas"), "vitrine");
    expect(regiao("resultados")!.textContent).toContain("1 notaVitrine de novembroPessoal / Ideias");
    await m.clicar("No texto");
    await m.digitar(campo("Procurar nas notas"), "gr");
    expect(regiao("resultados")!.textContent).toContain("Escreva 3 letras ou mais");
    await m.digitar(campo("Procurar nas notas"), "GROSSO");
    await m.ate("achar", () => regiao("resultados")!.textContent!.includes("Etiquetas"));
    expect(regiao("resultados")!.textContent).toContain("Papel mais grosso, letra maior.");
    await m.clicar(/^Etiquetas/);
    await m.ate("o editor abrir", () => m.raiz.querySelector(".notas-editor .cm-editor"));
    expect(view().state.doc.lineAt(view().state.selection.main.head).number).toBe(3);
    await m.digitar(campo("Procurar nas notas"), "nada disso");
    await m.ate("não achar", () => regiao("resultados")!.textContent!.includes("Nada com esse texto"));
  });

  it("anda pelo teclado: abre a pasta, desce e abre a nota", async () => {
    await abrirNotas();
    const arvore = regiao("arvore-das-notas")!;
    const tecla = async (key: string) => {
      await act(async () => void arvore.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
      await m.esperar();
    };
    for (const k of ["ArrowDown", "ArrowDown", "ArrowRight", "ArrowDown", "Enter"]) await tecla(k);
    await m.ate("abrir", () => regiao("topo-da-nota")?.textContent?.includes("2026-10-27"));
    await tecla("ArrowLeft");
    await tecla("ArrowLeft");
    expect(linhas()).not.toContain("2026-10-27");
  });

  it("cinco mil notas: só o que está à vista vai para a tela", async () => {
    const muitas = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`${BRAIN}/nota ${i}.md`, "x"]));
    await abrirNotas({ arquivos: muitas, soEstesArquivos: true });
    expect(m.raiz.querySelectorAll('[role="treeitem"]').length).toBeLessThan(60);
    expect(m.raiz.querySelector(".notas-total")!.textContent).toBe("5000");
  });

  it("vazio, sem a pasta e com a leitura que falha", async () => {
    await abrirNotas({ arquivos: { [`${BRAIN}/`]: "" }, soEstesArquivos: true });
    expect(m.textos()).toContain("Nenhuma nota ainda");
    m.desmontar();
    await abrirNotas({ arquivos: {}, soEstesArquivos: true });
    expect(m.raiz.querySelector(".notas-total")!.textContent).toBe("a criar");
    expect(m.textos()).toContain("A pasta Brain nasce com ela");
    m.desmontar();
    await abrirNotas({}, (x) => (x.arquivos.notas = () => ({ listar: async () => Promise.reject(new Error("/home/lia/Brain: Permission denied (os error 13)")), buscar: async () => ({ achadas: [], cortou: false }), ler: async () => ({ textos: [] }) })));
    expect(regiao("lista-das-notas")!.textContent).toBe("As notas não abriram: o sistema não deixa mexer neste arquivo.");
    expect(m.textos()).not.toContain("/home/lia");
  });
});

describe("escrever", () => {
  it("grava sozinho e volta igual ao sair da página", async () => {
    await abrirNotas();
    await abrir("Ideias", "Vitrine de novembro");
    await escrever("\nmais uma linha");
    await m.ate("o disco", () => no("Ideias/Vitrine de novembro.md")!.endsWith("mais uma linha"));
    await gravada();
    // Uma tecla e a página some antes da pausa.
    await escrever("!");
    await m.clicar("Quadro");
    await m.ate("o disco", () => no("Ideias/Vitrine de novembro.md")!.endsWith("linha!"));
    await m.clicar("Notas");
    expect(texto().endsWith("linha!")).toBe(true);
  });

  it("o disco recusa: a faixa diz, o texto fica, e sair do app pergunta", async () => {
    await abrirNotas();
    await abrir("CLAUDE");
    const trocar = mao.ensaio.arquivos.trocarDentro.bind(mao.ensaio.arquivos);
    mao.ensaio.arquivos.trocarDentro = () => {
      throw new Error("/home/lia/Brain/CLAUDE.md: No space left on device (os error 28)");
    };
    await escrever("importante");
    await m.ate("a faixa", () => regiao("faixa-da-nota"));
    expect(regiao("faixa-da-nota")!.textContent).toContain("Não gravei: o disco está sem espaço.");
    await m.clicar("Quadro");
    await act(async () => void window.dispatchEvent(new Event("tenancy:sair")));
    await m.ate("a pergunta", () => regiao("nao-gravou"));
    expect(regiao("nao-gravou")!.textContent).toContain("Há nota que não foi gravada.A nota CLAUDE: o disco está sem espaço.");
    expect(mao.ensaio.saiu).toBe(false);
    mao.ensaio.arquivos.trocarDentro = trocar;
    await m.clicar("Tentar de novo");
    await m.ate("sair", () => mao.ensaio.saiu);
    expect(no("CLAUDE.md")).toBe("# Brain de exemplo\nimportante");
  });

  it("o texto que não gravou volta na abertura seguinte, e só vai à nota quando a pessoa diz", async () => {
    await abrirNotas();
    await abrir("CLAUDE");
    const trocar = mao.ensaio.arquivos.trocarDentro.bind(mao.ensaio.arquivos);
    mao.ensaio.arquivos.trocarDentro = () => {
      throw new Error("sem espaço (os error 28)");
    };
    await escrever("importante");
    await m.ate("a cópia", () => regiao("faixa-da-nota")?.textContent?.includes("O texto está guardado neste computador"));
    await act(async () => void window.dispatchEvent(new Event("tenancy:sair")));
    await m.ate("a pergunta", () => regiao("nao-gravou"));
    expect(regiao("nao-gravou")!.textContent).toContain("o texto fica guardado neste computador e volta na próxima abertura");
    // O app morre aqui: ficam o disco e os rascunhos.
    const rascunhos = [...mao.ensaio.rascunhos];
    expect(rascunhos.length).toBe(1);
    mao.ensaio.arquivos.trocarDentro = trocar;
    m.desmontar();

    await abrirNotas({}, (x) => rascunhos.forEach(([id, l]) => x.ensaio.rascunhos.set(id, l)));
    expect(regiao("recado")!.textContent).toContain("O Tenancy fechou antes de gravar o que você escreveu em CLAUDE.");
    expect(m.textos()).toContain("Há texto seu que não foi gravado");
    expect(m.temBotao("Por recuperar: CLAUDE")).toBe(true);
    await m.clicar("Ver o texto");
    await m.ate("o editor abrir", () => m.raiz.querySelector(".notas-editor .cm-editor"));
    expect([texto(), regiao("situacao")!.textContent, no("CLAUDE.md")]).toEqual(["# Brain de exemplo\nimportante", "Por recuperar", "# Brain de exemplo\n"]);
    expect(regiao("faixa-da-nota")!.textContent).toContain("Você escreveu em 28/10, às ");
    expect(m.botao("Renomear").disabled).toBe(true);
    await m.clicar("Ver a do disco");
    expect(regiao("a-do-disco")!.textContent).toBe("# Brain de exemplo\n");
    await m.clicar("Descartar");
    await m.ate("a do disco", () => regiao("situacao")?.textContent === "Gravada");
    expect([texto(), mao.ensaio.rascunhos.size]).toEqual(["# Brain de exemplo\n", 0]);
    await m.clicar("Desfazer");
    await m.ate("o texto de volta", () => regiao("situacao")?.textContent === "Por recuperar");
    expect(texto()).toBe("# Brain de exemplo\nimportante");
    expect(m.textos()).not.toMatch(/[—·]/);
    await m.clicar("Recuperar");
    await gravada();
    await m.esperar();
    expect([no("CLAUDE.md"), mao.ensaio.rascunhos.size]).toEqual(["# Brain de exemplo\nimportante", 0]);
  });

  it("o rascunho que não se lê é dito pelo nome, e o app segue", async () => {
    await abrirNotas({}, (x) => x.ensaio.rascunhos.set("a", ["{estragado"]));
    expect(regiao("recado")!.textContent).toContain("Um rascunho não se leu inteiro e ficou guardado na pasta de dados do Tenancy: ilegivel-1.txt.");
    expect(m.textos()).toContain("Nenhuma nota aberta");
  });

  it("a que não gravou aparece no pé da lista e abre de lá", async () => {
    await abrirNotas();
    await abrir("CLAUDE");
    mao.ensaio.arquivos.trocarDentro = () => {
      throw new Error("x (os error 13)");
    };
    await escrever("importante");
    await linha("Ideias");
    await abrir("Vitrine de novembro");
    await m.clicar("Por gravar: CLAUDE");
    expect(texto()).toBe("# Brain de exemplo\nimportante");
  });

  it("mudou dos dois lados: nada por cima, dá para ver a do disco, e a escolha tem volta", async () => {
    await abrirNotas();
    await abrir("CLAUDE");
    mao.ensaio.arquivos.gravar(`${BRAIN}/CLAUDE.md`, "do Obsidian\r\n");
    await escrever("meu");
    await m.ate("o conflito", () => regiao("faixa-da-nota"));
    expect(regiao("faixa-da-nota")!.textContent).toContain("Qual fica?");
    expect(no("CLAUDE.md")).toBe("do Obsidian\r\n");
    await m.clicar("Ver a do disco");
    expect(regiao("a-do-disco")!.textContent).toBe("do Obsidian\n");
    await m.clicar("A do disco");
    expect([texto(), regiao("faixa-da-nota")]).toEqual(["do Obsidian\n", null]);
    await m.clicar("Desfazer");
    await m.ate("voltar", () => no("CLAUDE.md") === "# Brain de exemplo\r\nmeu");
    expect(texto()).toBe("# Brain de exemplo\nmeu");
  });

  it("guardar as duas põe a minha ao lado, com a hora", async () => {
    await abrirNotas();
    await abrir("CLAUDE");
    mao.ensaio.arquivos.gravar(`${BRAIN}/CLAUDE.md`, "de lá");
    await escrever("meu");
    await m.ate("o conflito", () => regiao("faixa-da-nota"));
    await m.clicar("Guardar as duas");
    const d = new Date(AS_14);
    const hora = `${String(d.getHours()).padStart(2, "0")}h05`;
    await m.ate("gravar", () => no(`CLAUDE (o que escrevi em 28-10 ${hora}).md`) === "# Brain de exemplo\nmeu");
    expect([no("CLAUDE.md"), texto()]).toEqual(["de lá", "de lá"]);
  });

  it("sumiu do disco: avisa, e grava de novo só quando a pessoa manda", async () => {
    await abrirNotas();
    await abrir("CLAUDE");
    mao.ensaio.arquivos.apagar(`${BRAIN}/CLAUDE.md`);
    await conferir();
    expect(regiao("faixa-da-nota")!.textContent).toContain("não está mais onde estava");
    expect(no("CLAUDE.md")).toBeNull();
    await m.clicar("Gravar de novo");
    expect(no("CLAUDE.md")).toBe("# Brain de exemplo\n");
  });

  it("o que não é UTF-8 só se lê", async () => {
    await abrirNotas({ arquivos: { [`${BRAIN}/velha.md`]: "caf\uFFFD" } });
    await abrir("velha");
    expect(regiao("situacao")!.textContent).toBe("Só para ler");
    expect(view().state.readOnly).toBe(true);
    expect(m.botao("Renomear").disabled).toBe(true);
  });
});

describe("criar, renomear e mover", () => {
  it("a nota nova só vai ao disco com a primeira tecla", async () => {
    await abrirNotas();
    await m.clicar("Nova nota");
    await m.digitar(campo("Nome"), "Plano: luz/vitrine");
    await m.digitar(campo("Pasta"), "Ideias");
    await naFolha("Criar");
    await m.ate("o editor", () => m.raiz.querySelector(".cm-editor"));
    expect(regiao("situacao")!.textContent).toBe("Ainda sem texto");
    expect(no("Ideias/Plano luz vitrine.md")).toBeNull();
    await escrever("oi");
    await m.ate("o disco", () => no("Ideias/Plano luz vitrine.md") === "# Plano luz vitrine\n\noi");
    await m.clicar("Nova nota");
    await m.digitar(campo("Nome"), "plano luz vitrine");
    await m.digitar(campo("Pasta"), "../fora");
    await naFolha("Criar");
    expect(regiao("folha-do-lugar")!.textContent).toContain("não pode começar com ponto");
    await m.digitar(campo("Nome"), "Plano luz vitrine");
    await m.digitar(campo("Pasta"), "Ideias");
    await naFolha("Criar");
    expect(regiao("folha-do-lugar")!.textContent).toContain("Já existe uma nota chamada");
  });

  it("a nota de hoje: a que existe abre; a que não existe nasce com a primeira tecla", async () => {
    await abrirNotas();
    await m.clicar("Nota de hoje");
    await m.ate("o editor", () => m.raiz.querySelector(".cm-editor"));
    expect(texto()).toBe("# Quarta-feira, 28 de outubro\n\n");
    expect(no("Diário/2026-10-28.md")).toBeNull();
    await escrever("- luz");
    await m.ate("o disco", () => no("Diário/2026-10-28.md")?.endsWith("- luz"));
    await linha("CLAUDE");
    await m.clicar("Nota de hoje");
    expect(texto()).toContain("- luz");
  });

  it("renomeia, acerta quem aponta, diz quantas e desfaz", async () => {
    await abrirNotas();
    const antes = no("Diário/2026-10-27.md");
    await abrir("Ideias", "Vitrine de novembro");
    await m.clicar("Renomear");
    await m.digitar(campo("Nome"), "Vitrine de verão");
    await naFolha("Renomear");
    await m.ate("renomear", () => no("Ideias/Vitrine de verão.md"));
    await m.ate("o recado", () => m.textos().includes("1 nota que aponta para ela foi acertada."));
    expect(no("Diário/2026-10-27.md")).toContain("[[Vitrine de verão]]");
    expect(texto()).toContain("# Vitrine de verão");
    await m.clicar("Desfazer");
    await m.ate("voltar", () => no("Diário/2026-10-27.md") === antes);
    expect(texto()).toContain("# Vitrine de novembro");
  });

  it("move pela lista de pastas; o destino ocupado é recusado na folha", async () => {
    await abrirNotas({ arquivos: { [`${BRAIN}/Oficina/CLAUDE.md`]: "outra" } });
    await abrir("CLAUDE");
    await m.clicar("Mover");
    await naFolha("Oficina");
    await naFolha("Mover");
    expect(regiao("folha-do-lugar")!.textContent).toContain("Já existe uma nota com esse nome");
    await naFolha("Ideias");
    await naFolha("Mover");
    await m.ate("mover", () => no("Ideias/CLAUDE.md"));
    expect(no("CLAUDE.md")).toBeNull();
  });
});

describe("a nota é texto de qualquer origem", () => {
  const HOSTIL = `cursor

<script>window.invadiu = 1</script>
<img src="https://exemplo.invalid/p.png" onerror="window.invadiu = 1">

![x](https://exemplo.invalid/p.png)
[a](javascript:window.invadiu=1)
[b](file:///etc/passwd)
[c](https://exemplo.invalid/pagina)
[d](../../fora.md)
[e](//exemplo.invalid/x)
[f](tauri://localhost/x)
[[Nota que não existe]]
`;
  it("abrir não executa, não carrega e não chama o app; clicar só passa pelo que é da web", async () => {
    const pediu = vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.reject(new Error("rede")));
    await abrirNotas({ arquivos: { [`${BRAIN}/hostil.md`]: HOSTIL } });
    const gravados = JSON.stringify(mao.ensaio.arquivos.todos());
    await abrir("hostil");
    expect((window as unknown as { invadiu?: number }).invadiu).toBeUndefined();
    expect(pediu).not.toHaveBeenCalled();
    expect(mao.ensaio.abertos).toEqual([]);
    const clicarNo = async (nome: string) => {
      const l = [...m.raiz.querySelectorAll<HTMLElement>(".cm-content [data-href], .cm-content [data-alvo]")].find((x) => x.textContent === nome)!;
      await act(async () => void l.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })));
      await m.esperar();
    };
    for (const l of ["a", "b", "d", "e", "f"]) await clicarNo(l);
    expect(mao.ensaio.abertos).toEqual([]);
    expect(m.textos()).toContain("O app só abre links da web e de e-mail.");
    await clicarNo("c");
    expect(mao.ensaio.abertos).toEqual(["https://exemplo.invalid/pagina"]);
    // O link para o que não existe abre a folha com o nome; nada nasce sem a pessoa criar.
    await clicarNo("Nota que não existe");
    expect(campo("Nome").value).toBe("Nota que não existe");
    expect(JSON.stringify(mao.ensaio.arquivos.todos())).toBe(gravados);
    pediu.mockRestore();
  });

  it("o atalho para fora não abre", async () => {
    await abrirNotas({ arquivos: { "/fora/segredo.md": "reservado", [`${BRAIN}/atalho.md`]: "" }, links: { [`${BRAIN}/atalho.md`]: "/fora/segredo.md" } });
    await linha("atalho");
    expect(m.textos()).toContain("É um atalho para fora das notas.");
    expect(m.textos()).not.toContain("reservado");
  });

  it("nenhum texto da página usa travessão ou ponto do meio", async () => {
    await abrirNotas();
    await m.clicar("Nova nota");
    expect(m.textos()).not.toMatch(/[—·]/);
  });
});
