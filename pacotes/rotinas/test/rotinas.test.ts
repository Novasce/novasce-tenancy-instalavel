import { describe, expect, it } from "vitest";
import { desligar, diasPorExtenso, duplicar, faltaPara, horaDeRodar, lerFrase, lerRotinas, ligar, mudar, nascida, proximaVez, quandoRoda, TODOS, UTEIS, type Rotina } from "../src/index";

const base: Rotina = { id: "r1", nome: "Quem espera", pedido: "Diz quem ficou sem resposta", dias: UTEIS, hora: "09:00", ia: "claude", pasta: "/home/lia/Brain", ligada: false, desde: null, atendida: null, ultima: null };
// 31/12/2026 é uma quinta-feira.
const as = (hora: string, dia = "2026-12-31") => `${dia}T${hora}`;

describe("a frase", () => {
  const casos: [string, number[], string | null, string][] = [
    ["Todo dia útil às 9h, diz quem ficou sem resposta", UTEIS, "09:00", "Diz quem ficou sem resposta"],
    ["Toda sexta às 16h30, junta o que eu escrevi na semana", [5], "16:30", "Junta o que eu escrevi na semana"],
    ["de segunda a sexta, 7:15, lê a agenda", UTEIS, "07:15", "Lê a agenda"],
    ["Às terças e quintas, ao meio-dia, confere o estoque.", [2, 4], "12:00", "Confere o estoque."],
    ["resume as notas todos os dias às 18 horas", TODOS, "18:00", "Resume as notas"],
    ["todo sábado às 8, lista as contas", [6], "08:00", "Lista as contas"],
    ["No fim de semana às 10h junta as fotos", [0, 6], "10:00", "Junta as fotos"],
  ];
  for (const [frase, dias, hora, pedido] of casos) it(frase, () => expect(lerFrase(frase)).toMatchObject({ dias, hora, pedido }));

  it("o que a frase não diz fica em branco, e nada se adivinha", () => {
    expect(lerFrase("confere os contratos")).toEqual({ nome: "Confere os contratos", pedido: "Confere os contratos", dias: [], hora: null });
    expect(lerFrase("toda segunda às 25h, avisa")).toMatchObject({ dias: [1], hora: null });
    // Rotina do mês ainda não há: "todo dia 5" não vira todo dia.
    expect(lerFrase("todo dia 5 às 9h, confere as contas").dias).toEqual([]);
    expect(lerFrase("todo dia 9h, confere as contas")).toMatchObject({ dias: TODOS, hora: "09:00" });
    expect(lerFrase("")).toEqual({ nome: "Rotina", pedido: "", dias: [], hora: null });
  });

  it("palavra parecida com dia ou hora fica no pedido", () => {
    expect(lerFrase("todo dia às 9h, manda a segunda via dos 12 boletos")).toMatchObject({ dias: TODOS, hora: "09:00", pedido: "Manda a segunda via dos 12 boletos" });
    expect(lerFrase("toda quinta às 8h, junta as sextas partes")).toMatchObject({ dias: [4], pedido: "Junta as sextas partes" });
  });
});

describe("nenhuma nasce ligada", () => {
  it("nem a cópia, nem a guardada com um valor torto", () => {
    const ligada = ligar(base, as("08:00"));
    expect([base.ligada, ligada.ligada, duplicar(ligada, "r2").ligada]).toEqual([false, true, false]);
    const guardadas = [{ ...base, ligada: "sim" }, { ...base, id: "r2", ligada: 1 }, { ...base, id: "r3" }, { ...base, id: "r4", ligada: true }, { ...ligada, id: "r5", hora: "9h" }];
    expect(lerRotinas(JSON.stringify(guardadas)).map((r) => r.ligada)).toEqual([false, false, false, false, false]);
    expect(lerRotinas(JSON.stringify([ligada]))).toEqual([ligada]);
  });

  it("a de um agente levado traz só o dia e a hora, mesmo de uma ligada", () => {
    const r = nascida({ ...ligar(base, as("08:00")), id: "r9", nome: "resumo", pedido: "Use a habilidade resumo.", pasta: "/home/lia/Loja", ultima: "x", ia: "codex" } as Rotina);
    expect(r).toEqual({ id: "r9", nome: "resumo", pedido: "Use a habilidade resumo.", dias: UTEIS, hora: "09:00", ia: "claude", pasta: "/home/lia/Loja", ligada: false, desde: null, atendida: null, ultima: null });
  });

  it("desligada, nenhuma hora do dia a faz rodar", () => {
    for (let m = 0; m < 1440; m++) expect(horaDeRodar(base, as(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`))).toBeNull();
  });

  it("sem pedido, dia ou hora ela não liga, e perder um deles desliga", () => {
    for (const falta of [{ pedido: " " }, { dias: [] }, { hora: null }]) {
      expect(faltaPara({ ...base, ...falta })).toHaveLength(1);
      expect(ligar({ ...base, ...falta }, as("08:00")).ligada).toBe(false);
    }
    expect(mudar(ligar(base, as("08:00")), { dias: [] }, as("08:30")).ligada).toBe(false);
  });

  it("texto que não é lista, ou quebrado, não vira rotina", () => {
    for (const t of [null, "", "{", "{}", "null", "[null,1,{}]"]) expect(lerRotinas(t)).toEqual([]);
  });
});

describe("a hora", () => {
  const r = ligar(base, as("08:00"));
  it("roda na hora, até dez minutos depois, uma vez só", () => {
    expect([as("08:59"), as("09:00"), as("09:09"), as("09:10")].map((a) => horaDeRodar(r, a))).toEqual([null, as("09:00"), as("09:00"), null]);
    expect(horaDeRodar({ ...r, atendida: as("09:00") }, as("09:03"))).toBeNull();
    expect(horaDeRodar({ ...r, atendida: as("09:00") }, as("09:00", "2027-01-01"))).toBe(as("09:00", "2027-01-01"));
  });

  it("dia que não é dela não roda, e ligar ou mudar depois da hora espera a próxima vez", () => {
    expect(horaDeRodar(r, as("09:00", "2027-01-02"))).toBeNull();
    expect(horaDeRodar(ligar(base, as("09:03")), as("09:04"))).toBeNull();
    expect(horaDeRodar(mudar(r, { hora: "10:00" }, as("10:02")), as("10:03"))).toBeNull();
    expect(horaDeRodar(desligar(r), as("09:00"))).toBeNull();
  });

  it("a próxima vez, em palavras", () => {
    expect(proximaVez(r, as("08:30"))).toBe(as("09:00"));
    expect(quandoRoda(proximaVez(r, as("08:30"))!, as("08:30"))).toBe("hoje, às 9h");
    expect(quandoRoda(proximaVez(r, as("09:30"))!, as("09:30"))).toBe("amanhã, às 9h");
    expect(quandoRoda(proximaVez(r, as("09:30", "2027-01-01"))!, as("09:30", "2027-01-01"))).toBe("na segunda, às 9h");
    expect(proximaVez(base, as("08:30"))).toBeNull();
    expect([UTEIS, TODOS, [5], [6], [2, 4], [1, 3, 5], []].map(diasPorExtenso)).toEqual(["Dias úteis", "Todo dia", "Toda sexta", "Todo sábado", "Terça e quinta", "Segunda, quarta e sexta", "Sem dia"]);
  });
});
