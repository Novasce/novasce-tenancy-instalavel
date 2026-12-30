import { expect, it } from "vitest";
import { idade, juntarUso, linhasDasContas, quandoRenova, type Limites, type Uso, type UsoDaConta } from "../src";
import { em, H, MIN } from "./ajuda";

const agora = em(2026, 11, 25, 10); // uma quarta-feira
const limites = (p: Partial<Limites>): Limites => ({ lidoEm: agora, login: "a", cincoHoras: null, semana: null, ...p });
const conta = (p: Partial<UsoDaConta>): UsoDaConta => ({ pasta: "", login: "a", limites: null, ilegivel: false, ...p });
const uso = (claude: UsoDaConta[], codex: Limites | null = null): Uso => ({ claude, codex });
const claude = (u: Uso | null, contas: { nome: string; pasta: string }[] = []) => linhasDasContas(u, contas, agora).slice(0, -1);

it("mostra a janela mais cheia, com quando ela renova", () => {
  const l = limites({ cincoHoras: { usado: 34, renovaEm: agora + H }, semana: { usado: 82, renovaEm: em(2026, 11, 26, 5) } });
  expect(claude(uso([conta({ limites: l })]))).toEqual([
    { id: "claude:", nome: "Claude", valor: "5 h 34%, semana 82%", detalhe: "renova amanhã às 05:00", parte: 0.82, atencao: true },
  ]);
});

it("a janela que já renovou e a que não veio não viram número", () => {
  const l = limites({ lidoEm: agora - 3 * H, cincoHoras: { usado: 90, renovaEm: agora }, semana: { usado: 12.4, renovaEm: null } });
  expect(claude(uso([conta({ limites: l })]))[0]).toMatchObject({ valor: "semana 12%, há 3 h", detalhe: "", atencao: false });
  const nada = limites({ cincoHoras: { usado: 90, renovaEm: agora - 1 } });
  expect(claude(uso([conta({ limites: nada })]))[0].valor).toBe("sem leitura");
});

it("o número de outro login não vale, e quem saiu fica sem login", () => {
  const l = limites({ login: "b", semana: { usado: 50, renovaEm: null } });
  expect(claude(uso([conta({ limites: l })]))[0].valor).toBe("sem leitura");
  expect(claude(uso([conta({ login: null, limites: l })]))[0].valor).toBe("sem login");
  expect(claude(uso([conta({ login: null, ilegivel: true })]))[0].valor).toBe("sem leitura");
  expect(claude(null)[0].valor).toBe("lendo");
});

it("o mesmo login em duas pastas mostra a leitura mais nova nas duas", () => {
  const velha = conta({ limites: limites({ lidoEm: agora - 5 * H, semana: { usado: 20, renovaEm: null } }) });
  const nova = conta({ pasta: "/c/atelie", limites: limites({ semana: { usado: 60, renovaEm: null } }) });
  const linhas = claude(uso([velha, nova]), [{ nome: "Ateliê", pasta: "/c/atelie" }]);
  expect(linhas.map((l) => [l.nome, l.valor])).toEqual([["Claude, Principal", "semana 60%"], ["Claude, Ateliê", "semana 60%"]]);
});

it("a leitura que falhou fica com a de antes", () => {
  const boa = conta({ limites: limites({ semana: { usado: 20, renovaEm: null } }) });
  const antes = uso([boa], limites({ login: null }));
  expect(juntarUso(antes, uso([conta({ login: null, ilegivel: true })]))).toEqual(antes);
  expect(juntarUso(null, uso([conta({ ilegivel: true })])).claude[0].ilegivel).toBe(true);
  expect(juntarUso(antes, uso([conta({ login: null })])).claude[0].login).toBeNull();
});

it("o ChatGPT vem por último, com os limites dele", () => {
  const l = limites({ login: null, cincoHoras: { usado: 30, renovaEm: null }, semana: { usado: 6, renovaEm: null } });
  expect(linhasDasContas(uso([], l), [], agora)[1]).toMatchObject({ nome: "ChatGPT", valor: "5 h 30%, semana 6%", parte: 0.3 });
  expect(linhasDasContas(uso([]), [], agora)[1].valor).toBe("sem leitura");
});

it("diz há quanto tempo leu e quando renova", () => {
  expect([59 * MIN, H, 23 * H, 24 * H, 50 * H].map((d) => idade(agora - d, agora))).toEqual(["", "há 1 h", "há 23 h", "há 1 dia", "há 2 dias"]);
  const q = (dia: number, h: number, mes = 11) => quandoRenova(em(2026, mes, dia, h), agora);
  expect([q(25, 14), q(26, 5), q(28, 14), q(1, 14, 12), q(3, 14, 12)]).toEqual(["hoje às 14:00", "amanhã às 05:00", "no sábado às 14:00", "na terça às 14:00", "em 3/12 às 14:00"]);
});
