import { describe, expect, it } from "vitest";
import { ArquivosNaMemoria } from "@novasce/pastas";
import { chamaAHabilidade, conferir, nomesDoCerebro, oQueVai, type DoPrimeiro } from "../src/index";

const DE: DoPrimeiro = { nomes: ["Oficina do Norte"], arquivos: ["Pedidos de março.md", "Marina Prado.md", "moldes", "2026", "Visitas", "CLAUDE.md", "continuar"] };

describe("o que vai e o que fica", () => {
  const h = { pasta: "resumo", caminho: ".agents/skills/resumo/SKILL.md", texto: "1. Ler\n", outros: 3, naoUsa: null, naoInstala: null, lida: { nome: null, frase: "", passos: [], aviso: null } };
  const r = { id: "r1", nome: "Resumo da Marina", pedido: "Use a habilidade resumo. Só os da Marina", dias: [1], hora: "08:00", ia: "codex", pasta: "/home/lia/Oficina do Norte", ligada: true, desde: "x", atendida: "y", ultima: "z" };
  it("vai o nome, o texto, o dia e a hora, e nem um campo a mais", () => {
    expect(oQueVai(h, [r])).toEqual({ pasta: "resumo", texto: "1. Ler\n", horarios: [{ dias: [1], hora: "08:00" }] });
  });
  it("só está limpo sem nada marcado no texto e no nome, e com o que levar", () => {
    const vai = oQueVai(h, [r]);
    expect(conferir(vai, DE).limpo).toBe(true);
    for (const m of [{ pasta: "resumo-do-norte" }, { texto: "Para Lia, da Oficina" }, { texto: " " }, { pasta: " " }]) expect(conferir({ ...vai, ...m }, DE).limpo).toBe(false);
  });
  it("a rotina chama pelo arquivo ou pelo nome, e só o deste cérebro", () => {
    const sim = (p: string) => chamaAHabilidade(p, "/casa/Oficina do Norte", h);
    expect(["Use a habilidade resumo (.agents/skills/resumo/SKILL.md).", "usa a habilidade resumo", "Use a habilidade “resumo”.", "Lê /casa/Oficina do Norte/.agents/skills/resumo/SKILL.md"].map(sim)).toEqual([true, true, true, true]);
    expect(["Faz o resumo", "Use a habilidade resumo-da-tarde", "Use a habilidade resumo (/outra/.agents/skills/resumo/SKILL.md)", ""].map(sim)).toEqual([false, false, false, false]);
  });
});

it("os nomes do cérebro: tudo o que há nele, sem o que é do próprio agente; o que não abre se diz", async () => {
  const B = "/casa/Oficina";
  const a = new ArquivosNaMemoria({ [`${B}/Notas/Uma.md`]: "", [`${B}/Notas/conta.pdf`]: "", [`${B}/.agents/skills/resumo/SKILL.md`]: "", [`${B}/.agents/skills/resumo/tabela.csv`]: "", [`${B}/.agents/skills/outra/SKILL.md`]: "" });
  const lista = { pastas: ["Notas"], fechadas: 0, cortou: false };
  const r = await nomesDoCerebro(a, B, "resumo", lista);
  expect([r.nomes.sort(), r.inteiro]).toEqual([["Notas", "SKILL.md", "Uma.md", "conta.pdf", "outra", "tabela.csv"], true]);
  for (const l of [{ ...lista, fechadas: 1 }, { ...lista, cortou: true }]) expect((await nomesDoCerebro(a, B, "resumo", l)).inteiro).toBe(false);
  const listar = a.listar.bind(a);
  a.listar = (p: string) => (p.endsWith("/Notas") ? (() => { throw new Error("sem permissão"); })() : listar(p));
  expect((await nomesDoCerebro(a, B, "resumo", lista)).inteiro).toBe(false);
});
