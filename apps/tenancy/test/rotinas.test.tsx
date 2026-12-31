// As Rotinas, pela tela: nascem de uma frase, nenhuma nasce ligada, e nada roda sem a pessoa ligar.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { preferenciasNaMemoria, type Escolhas } from "../src/casca/preferencias";
import { maoDeEnsaio, type OpcoesDoEnsaio } from "../src/mao/ensaio";
import { rotinasNaMemoria } from "../src/rotinas/estado";
import { criarHeadless, montar, type Montado } from "./montar";

// Uma quinta-feira, no fuso deste computador: a hora da rotina é a da parede.
const as = (hora: string, dia = "2026-12-31") => new Date(`${dia}T${hora}:00`).getTime();
let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

async function cena(o: { guarda?: ReturnType<typeof rotinasNaMemoria>; escolhas?: Partial<Escolhas>; ensaio?: OpcoesDoEnsaio; hora?: string } = {}) {
  const relogio = { agora: as(o.hora ?? "08:00") };
  const mao = maoDeEnsaio(o.ensaio);
  const bancada = new Bancada(mao, () => relogio.agora);
  const guarda = o.guarda ?? rotinasNaMemoria();
  const preferencias = preferenciasNaMemoria({ modoAvancado: true, caraNova: true, ...o.escolhas });
  m = await montar(<App mao={mao} preferencias={preferencias} bancada={bancada} criarTerminal={criarHeadless} guardaDasRotinas={guarda} semRelogio />);
  if (m.temBotao("Rotinas")) await m.clicar("Rotinas");
  const dar = async (hora: string, dia?: string) => {
    relogio.agora = as(hora, dia);
    await act(async () => void window.dispatchEvent(new Event("tenancy:rotinas")));
    await m!.esperar();
  };
  return { mao, bancada, guarda, dar, relogio };
}
const q = (s: string) => m!.raiz.querySelector(s);
const campo = () => q("[aria-label='A rotina numa frase']") as HTMLInputElement;
async function criar(frase: string) {
  await m!.digitar(campo(), frase);
  await m!.clicar("Fazer o rascunho");
}
const FRASE = "Todo dia útil às 9h, diz quem ficou sem resposta";
const NOME = "Diz quem ficou sem resposta";
const estado = () => q("[data-regiao=estado-da-rotina]")?.textContent;

describe("nenhuma rotina nasce ligada", () => {
  it("a frase vira rascunho desligado, e a hora passa sem abrir nada", async () => {
    const { bancada, dar, guarda } = await cena();
    expect(m!.textos()).toContain("Nenhuma rotina ainda");
    await criar(FRASE);
    expect([q(".cn-rt-quando")?.textContent, estado()]).toEqual(["9hDias úteis", "Desligada. Ainda não rodou."]);
    expect(q("[role=switch]")?.getAttribute("aria-checked")).toBe("false");
    expect(JSON.parse(guarda.ler()!)[0].ligada).toBe(false);
    for (const h of ["08:59", "09:00", "09:05", "12:00"]) await dar(h);
    await dar("09:00", "2027-01-01");
    expect(bancada.sessoes()).toHaveLength(0);
  });

  it("a cópia e a que volta do Esquecer também nascem desligadas", async () => {
    const { guarda } = await cena();
    await criar(FRASE);
    await m!.clicar(`Ligar: ${NOME}`);
    await m!.clicar(`Editar: ${NOME}`);
    await m!.clicar("Duplicar");
    const ligadas = () => JSON.parse(guarda.ler()!).map((r: { nome: string; ligada: boolean }) => [r.nome, r.ligada]);
    expect(ligadas()).toEqual([[NOME, true], [`${NOME}, cópia`, false]]);
    await m!.clicar(`Editar: ${NOME}`);
    await m!.clicar("Esquecer");
    expect(ligadas()).toEqual([[`${NOME}, cópia`, false]]);
    await m!.clicar("Desfazer");
    expect(ligadas()).toEqual([[NOME, false], [`${NOME}, cópia`, false]]);
  });

  it("sem dia ou sem hora ela não liga, e a tela diz o que falta", async () => {
    await cena();
    await criar("confere os contratos");
    expect([estado(), m!.botao("Ligar: Confere os contratos").disabled]).toEqual(["Falta dizer o dia e a hora. Ainda não rodou.", true]);
    await m!.clicar("Editar: Confere os contratos");
    await m!.clicar("sexta");
    await m!.digitar(q("[aria-label='A que horas']") as HTMLInputElement, "16:30");
    await m!.clicar("Guardar");
    expect([q(".cn-rt-quando")?.textContent, m!.botao("Ligar: Confere os contratos").disabled]).toEqual(["16h30Toda sexta", false]);
  });
});

describe("ligada pela pessoa", () => {
  it("roda uma vez na hora, numa sessão à vista, com o pedido entregue; a próxima espera a sessão fechar", async () => {
    const { mao, bancada, dar } = await cena();
    await criar(FRASE);
    await m!.clicar(`Ligar: ${NOME}`);
    expect(q("h1 .cn-segunda")?.textContent).toBe(`A próxima é ${NOME}, hoje, às 9h.`);
    await dar("08:59");
    expect(bancada.sessoes()).toHaveLength(0);
    await dar("09:00");
    await dar("09:01");
    const [s] = bancada.sessoes();
    expect([bancada.sessoes().length, s.nome, s.programa, s.pasta]).toEqual([1, NOME, "claude", "/home/lia/Brain"]);
    // A pessoa continua na página em que estava.
    expect(q("[data-pagina=rotinas]")).toBeTruthy();
    expect(m!.temBotao(`Ver a sessão: ${NOME}`)).toBe(true);
    // A sessão está à vista antes de o pedido entrar; ele entra quando a caixa da CLI fica livre.
    await m!.ate("o pedido entregue", () => estado()?.includes("o Claude recebeu o pedido"));
    expect(mao.ensaio.pedidos(mao.ensaio.terminais()[0].id)).toEqual(["Diz quem ficou sem resposta"]);
    await dar("09:00", "2027-01-01");
    expect([bancada.sessoes().length, estado()]).toEqual([1, "Roda na segunda, às 9h. Em 01/01, às 9h, não rodou: a sessão da última vez ainda está aberta."]);
    expect(mao.ensaio.terminais()).toHaveLength(1);
  });

  it("fechou e abriu o app: segue ligada, e a hora já atendida não roda de novo", async () => {
    const { guarda, dar } = await cena();
    await criar(FRASE);
    await m!.clicar(`Ligar: ${NOME}`);
    await dar("09:00");
    m!.desmontar();
    const depois = await cena({ guarda, hora: "09:04" });
    await depois.dar("09:05");
    expect(depois.bancada.sessoes()).toHaveLength(0);
    await depois.dar("09:00", "2027-01-01");
    expect(depois.bancada.sessoes()).toHaveLength(1);
  });

  it("com a cara nova ou o modo avançado desligado, nem a ligada roda", async () => {
    const { guarda } = await cena();
    await criar(FRASE);
    await m!.clicar(`Ligar: ${NOME}`);
    for (const escolhas of [{ caraNova: false }, { modoAvancado: false }]) {
      m!.desmontar();
      const c = await cena({ guarda, escolhas });
      expect(m!.temBotao("Rotinas")).toBe(false);
      await c.dar("09:00");
      expect(c.bancada.sessoes()).toHaveLength(0);
    }
  });

  it("sem a ferramenta instalada, diz que não rodou e não tenta de novo na mesma hora", async () => {
    const { bancada, dar } = await cena({ ensaio: { clis: { bash: { versao: "x", ajuda: "x" }, claude: "ausente" } } });
    await criar(FRASE);
    await m!.clicar(`Ligar: ${NOME}`);
    await dar("09:00");
    expect(q("[data-regiao=recado]")?.textContent).toContain(`A rotina ${NOME} não rodou: o Claude não respondeu neste computador.`);
    bancada.limparRecado();
    await dar("09:01");
    expect([bancada.recadoAtual, bancada.sessoes().length]).toEqual([null, 0]);
  });
});

it("se o pedido ainda espera a caixa da CLI, a vez seguinte também é dita, e não pulada calada", async () => {
  const { bancada, dar } = await cena();
  await criar(FRASE);
  await m!.clicar(`Ligar: ${NOME}`);
  await dar("09:00");
  await dar("09:00", "2027-01-04");
  expect([bancada.sessoes().length, estado()?.includes("Em 04/01, às 9h, não rodou: a sessão da última vez ainda está aberta.")]).toEqual([1, true]);
});

it("Testar agora abre a sessão com o pedido, mesmo desligada, e ela continua desligada", async () => {
  const { bancada, guarda } = await cena();
  await criar(FRASE);
  await m!.clicar(`Testar agora: ${NOME}`);
  expect([bancada.sessoes().length, q("[data-regiao=cabeca-da-sessao] .nome")?.textContent, JSON.parse(guarda.ler()!)[0].ligada]).toEqual([1, NOME, false]);
});
