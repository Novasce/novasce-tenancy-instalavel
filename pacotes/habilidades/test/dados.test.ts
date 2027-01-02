import { describe, expect, it } from "vitest";
import { procurarDados, trocarDado, type DoPrimeiro } from "../src/index";

const DE: DoPrimeiro = { nomes: ["Oficina do Norte"], arquivos: ["Pedidos de março.md", "Marina Prado.md", "moldes", "2026", "Visitas", "CLAUDE.md", "continuar", "LEIA.txt"] };
const acha = (t: string, de = DE) => procurarDados(t, de).map((a) => [a.tipo, a.texto]);
const tipos = (t: string) => [...new Set(procurarDados(t, { nomes: [], arquivos: [] }).map((a) => a.tipo))];

describe("o que tem forma de dado", () => {
  const casos: [string, string[]][] = [
    ["lia@exemplo.invalid", ["email"]],
    ["@oficina.exemplo", ["perfil"]],
    ["https://exemplo.invalid/a?b=1", ["site"]],
    ["www.exemplo.invalid", ["site"]],
    ["exemplo.com.br", ["site"]],
    ["10.0.0.12", ["site"]],
    ["/home/lia/x", ["caminho"]],
    ["~/Notas", ["caminho"]],
    ["C:\\Users\\lia", ["caminho"]],
    ["Clientes/", ["caminho"]],
    ["Notas/Pedidos/Um", ["caminho"]],
    ["tabela.xlsx", ["arquivo"]],
    ["[[Uma nota]]", ["arquivo"]],
    ["[a tabela](tabela)", ["arquivo"]],
    ["000.111.222-33", ["documento"]],
    ["00.111.222/0001-33", ["documento"]],
    ["A1.B2C.3D4/E5F6-77", ["documento"]],
    ["(79) 90000-0000", ["telefone"]],
    ["+55 79 9 0000 0000", ["telefone"]],
    ["3000-0000", ["telefone"]],
    ["49000-000", ["telefone"]],
    ["conta 12345-6", ["numero"]],
    ["R$ 1.250,00", ["valor"]],
    ["R$ 3 mil", ["valor"]],
    ["US$ 40", ["valor"]],
    ["1250 reais", ["valor"]],
    ["dois mil e quinhentos reais", ["valor"]],
    ["1.250,00", ["valor"]],
    ["sk-exemplo0000000000000000", ["chave"]],
    ["senha: girassol", ["chave"]],
    ["pa\u200Blavra", ["escondida"]],
  ];
  for (const [t, tipo] of casos) it(JSON.stringify(t), () => expect([tipos(`Usa ${t} agora`), tipos(t)]).toEqual([tipo, tipo]));

  it("o texto comum de um passo a passo não se marca", () => {
    const t = "\uFEFF---\nname: resumo-de-segunda\ndescription: Lê a semana e escreve o resumo.\n---\n# Resumo\n\n1. Ler o que entrou nos últimos 7 dias, das 8h às 18h30.\n2. Separar por assunto e/ou por dia (até 12 itens).\n3. Conferir no arquivo CLAUDE.md, p.ex. o tom.\n\nFeito em 30/12/2026 e 2026-12-31. Nota 9,5; 40% no máximo.\n";
    expect(procurarDados(t, { nomes: [], arquivos: [] })).toEqual([]);
  });
});

describe("os nomes que se conhecem", () => {
  it("o do cliente, com qualquer caixa, acento e sinal, e cada palavra dele", () => {
    expect(acha("a OFICINA DO NORTE, a oficina-do-norte, a OficinaDoNorte2 e as oficinas do norte")).toEqual([["cliente", "OFICINA DO NORTE"], ["cliente", "oficina-do-norte"], ["cliente", "OficinaDoNorte2"], ["cliente", "norte"]]);
    expect(acha("o pessoal da Óficina do dia")).toEqual([["cliente", "Óficina"]]);
    expect(acha("quebra a Oficina\ndo Norte")).toEqual([["cliente", "Oficina\ndo Norte"]]);
  });
  it("o de arquivo e de pasta, com e sem a extensão; a parte dele, só como nome próprio", () => {
    expect(acha("abre pedidos de março e Pedidos de Marco.md")).toEqual([["arquivo", "pedidos de março"], ["arquivo", "Pedidos de Marco.md"]]);
    expect(acha("olha em moldes e em visitas de 2026")).toEqual([["arquivo", "moldes"], ["arquivo", "visitas"], ["arquivo", "2026"]]);
    expect(acha("manda para Marina. Pedidos novos primeiro, e um prado verde.")).toEqual([["arquivo", "Marina"]]);
  });
  it("o que o aplicativo põe em todo cérebro não é de ninguém", () => expect(acha("Leia o CLAUDE.md e a pasta continuar.")).toEqual([]));
  it("o que se encosta é um achado só, e o texto é o do lugar", () => {
    const t = "em /home/lia/Oficina do Norte/Pedidos de março.md hoje";
    for (const a of procurarDados(t, DE)) expect(t.slice(a.inicio, a.fim)).toBe(a.texto);
    expect(acha(t).map((x) => x[1]).join("|")).toContain("/home/lia/Oficina do Norte/Pedidos de março.md");
  });
  it("dez mil nomes e um texto grande não travam", () => {
    const de = { nomes: ["Oficina do Norte"], arquivos: Array.from({ length: 10_000 }, (_, i) => `Cliente número ${i}.md`) };
    const antes = Date.now();
    procurarDados("Ler o que entrou na semana, 1 a 1, e dizer o que falta. ".repeat(4_000) + "a".repeat(20_000) + "-9".repeat(10_000), de);
    expect(Date.now() - antes).toBeLessThan(3_000);
  });
});

describe("trocar e tirar", () => {
  const um = (t: string) => procurarDados(t, DE)[0];
  it("mexe num achado só, e o resto fica como está", () => {
    const t = "Escreve à Marina, e depois à Marina.";
    const r = trocarDado(t, um(t), "pessoa do cliente");
    expect(r).toBe("Escreve à pessoa do cliente, e depois à Marina.");
    expect(acha(r)).toEqual([["arquivo", "Marina"]]);
    expect(trocarDado("Escreve à Marina, hoje", um("Escreve à Marina, hoje"), "")).toBe("Escreve à, hoje");
    expect(trocarDado("a Marina vem", um("a Marina vem"), "")).toBe("a vem");
  });
  it("o que a pessoa escreve no lugar também se procura", () => {
    const t = "Liga para 3000-0000.";
    expect(acha(trocarDado(t, um(t), "lia@exemplo.invalid"))).toEqual([["email", "lia@exemplo.invalid"]]);
  });
});
