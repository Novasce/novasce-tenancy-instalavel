import { describe, expect, it } from "vitest";
import { corpoDoCadastro, entender, ESPERA_DO_FREIO_MS, lerCadastro, lerLista, lerPedido, modeloDoPedido, TETO_DO_PORQUE, TETO_DO_TITULO, textoParaFora, semOPedido, type Resposta } from "../src";

const AGORA = Date.parse("2027-01-02T12:00:00Z");
const ID = "0a4f0000-0000-4000-8000-000000000001";
const CHAVE = "6f1c0000-0000-4000-8000-000000000001";
const bom = { id: ID, chave: CHAVE, estado: "ESPERANDO", venceEm: "2027-01-02T12:30:00.000Z", decididoEm: null, abertoEm: null };
const IMPRESSAO = "0f".repeat(32);
const veio = (status: number, corpo: unknown = {}): Resposta => ({ tipo: "veio", status, corpo: typeof corpo === "string" ? corpo : JSON.stringify(corpo) });
const ler = (r: Resposta) => entender(r, lerPedido, AGORA);

describe("o que cada resposta quer dizer", () => {
  it("só o 200 com um pedido inteiro vale como resposta", () => {
    expect(ler(veio(200, { data: bom }))).toEqual({ tipo: "ok", valor: { id: ID, chave: CHAVE, estado: "ESPERANDO", venceEm: bom.venceEm, modo: null, impressao: null } });
    expect(ler(veio(200, { data: { ...bom, modo: "SUPERVISIONADO", impressao: IMPRESSAO } }))).toMatchObject({ valor: { modo: "SUPERVISIONADO", impressao: IMPRESSAO } });
    for (const torto of [{ modo: "supervisionado", impressao: IMPRESSAO.toUpperCase() }, { modo: 1, impressao: "0f" }]) expect(ler(veio(200, { data: { ...bom, ...torto } }))).toMatchObject({ valor: { modo: null, impressao: null } });
    expect(ler(veio(200, { data: { ...bom, chave: CHAVE.toUpperCase() } })), "a chave fica como veio").toMatchObject({ valor: { chave: CHAVE.toUpperCase() } });
    for (const torto of [{}, { data: null }, { data: { ...bom, estado: "TALVEZ" } }, { data: { ...bom, id: "../outra" } }, { data: { ...bom, venceEm: "logo" } }, "<html>"]) {
      expect(ler(veio(200, torto)).tipo, JSON.stringify(torto)).toBe("duvida");
    }
    expect(ler(veio(201, { data: bom })).tipo).toBe("duvida");
    expect(ler(veio(302)).tipo).toBe("duvida");
  });

  it("os erros do contrato", () => {
    expect(ler({ tipo: "rede" }).tipo).toBe("duvida");
    expect(ler({ tipo: "sem-sessao" }).tipo).toBe("sem-sessao");
    expect(ler(veio(500)).tipo).toBe("duvida");
    expect(ler(veio(400)).tipo).toBe("recusou");
    expect(ler(veio(401)).tipo).toBe("sem-sessao");
    expect(ler(veio(403)).tipo).toBe("sem-prova");
    expect(ler(veio(404)).tipo).toBe("nao-achou");
    expect(ler(veio(409))).toEqual({ tipo: "conflito", estado: null });
    expect(ler(veio(409, { code: "SESSAO_PEDIDA_CHAVE_DE_OUTRO", estado: "VENCIDO" }))).toEqual({ tipo: "conflito", estado: "VENCIDO" });
    expect(ler(veio(409, { code: "SESSAO_PEDIDA_JA_RESOLVIDA", estado: "ABERTO" }))).toEqual({ tipo: "resolvido", estado: "ABERTO" });
    expect(ler(veio(409, { code: "SESSAO_PEDIDA_JA_RESOLVIDA", estado: "x" }))).toEqual({ tipo: "resolvido", estado: null });
    expect(ler(veio(429, { code: "SESSAO_PEDIDA_DEMAIS", voltaEm: "2027-01-02T12:40:00Z" }))).toEqual({ tipo: "espere", ate: AGORA + 40 * 60_000 });
    expect(ler(veio(429, { code: "SESSAO_PEDIDA_ESPERANDO_DEMAIS", voltaEm: "2027-01-02T12:10:00Z" }))).toEqual({ tipo: "sem-vaga", ate: AGORA + 10 * 60_000 });
    expect(ler(veio(429, { voltaEm: "2020-01-01T00:00:00Z" }))).toEqual({ tipo: "espere", ate: AGORA + ESPERA_DO_FREIO_MS });
  });

  it("a lista deixa de fora o pedido torto e não aceita o que não é lista", () => {
    expect(lerLista({ pedidos: [bom, { ...bom, id: 3 }] })).toHaveLength(1);
    expect(lerLista({ pedidos: "nenhum" })).toBeNull();
    expect(lerLista(null)).toBeNull();
  });

  it("o modelo cabe no que a API aceita", () => {
    expect(modeloDoPedido("Opus 4.8")).toBe("Opus 4.8");
    for (const ruim of [null, "padrão do Claude Code", "/caminho", "a".repeat(31), "Opus. Ela segue sozinha"]) expect(modeloDoPedido(ruim)).toBe("Claude");
  });

  it("o cadastro não leva o nome do computador na rede, e o token só vale na forma dele", () => {
    expect(corpoDoCadastro({ nome: " ", sistema: "linux", sorteio: "ab12" })).toEqual({ hostname: "tenancy-ab12", sistema: "LINUX", formato: "DESKTOP", papel: "PESSOAL" });
    expect(corpoDoCadastro({ nome: "O da sala", sistema: "windows", sorteio: "ab12" })).toMatchObject({ name: "O da sala", sistema: "WINDOWS" });
    const token = ["nvos", "m", "exemplo"].join("_");
    expect(lerCadastro({ maquina: { id: ID }, token })).toEqual({ id: ID, token });
    expect(lerCadastro({ maquina: { id: ID }, token: "outro\r\nX-Linha: A" })).toBeNull();
  });
});

describe("o texto que sai", () => {
  const c = { caminhos: ["/home/lia/Espaços/Ateliê", "/home/lia"], pastas: ["Ateliê", "vitrine-nova"] };
  const fora = (t: string, teto = TETO_DO_PORQUE) => textoParaFora(t, teto, c);

  it("caminho nenhum passa, com espaço, acento ou aspas", () => {
    const casos: [string, string][] = [
      ["Ler /home/lia/Espaços/Ateliê/notas.md agora", "Ler (caminho retirado) agora"],
      ["Está em ~/repos/site e em C:\\Users\\lia\\x", "Está em (caminho retirado) e em (caminho retirado)"],
      ["Abrir file:///etc/passwd", "Abrir (caminho retirado)"],
      ["Mexer em src/tela/App.tsx e README.md", "Mexer em (caminho retirado) e README.md"],
      ["Na rede \\\\servidor\\pasta", "Na rede (caminho retirado)"],
      ["Seguir no Ateliê", "Seguir no (pasta)"],
      ["Publicar a vitrine-nova hoje", "Publicar a (pasta) hoje"],
      ["Olhar em /tmp", "Olhar em (caminho retirado)"],
    ];
    for (const [de, para] of casos) expect(fora(de)).toBe(para);
  });

  it("o que é só texto fica", () => {
    for (const t of ["Revisar e/ou publicar", "Entrega em 02/01/2027", "Metade (1/2) pronta", "Ateliês da cidade"]) expect(fora(t)).toBe(t);
  });

  it("uma linha só, sem letra invisível nem direção trocada, sem chave comprida", () => {
    expect(fora("um\n\tdois\u202E três\u200B\u0007")).toBe("um dois três");
    expect(fora(`com ${"a1".repeat(20)} no meio`)).toBe("com (retirado) no meio");
  });

  it("o corte cabe no teto da API e não parte uma letra", () => {
    const t = fora("palavra ".repeat(100), TETO_DO_TITULO);
    expect(t.length).toBeLessThanOrEqual(TETO_DO_TITULO);
    expect(t.endsWith("…")).toBe(true);
    // A conta é em pontos de código, com o texto em NFC.
    const e = fora("😀 ".repeat(100), 10);
    expect([...e].length).toBe(10);
    expect(fora("😀".repeat(10), 10)).toBe("😀".repeat(10));
    expect(fora("e\u0301".repeat(10), 10)).toBe("é".repeat(10));
    expect(/^(😀 ?)*…$/u.test(e)).toBe(true);
  });

  it("a linha que copia o texto do pedido não vai", () => {
    const pedido = "Leia as notas da loja.\nTroque a foto da capa pela da fachada e publique.";
    expect(semOPedido(["Falta a capa.", "Troque a foto da  capa pela da fachada e publique."], pedido)).toEqual(["Falta a capa."]);
    expect(semOPedido(["Falta pouco. Troque a foto da capa pela da fachada e publique."], pedido)).toEqual([]);
  });
});
