// A geometria dos Cérebros e habilidades, que só existem na cara nova: trocar de destino, marcar
// o sim, escolher a sessão e escrever o pedido não movem nada, e nada passa da largura.
import { flushSync } from "react-dom";
import type { ResultadoDaAcao } from "../../../sonda/src/medir";
import { Bancada } from "../bancada/bancada";
import { BRAIN, maoDeEnsaio } from "../mao/ensaio";

type Montado = { raiz: HTMLElement; desmontar: () => void };
const SKILL = (nome: string, passo: string) => `---\nname: ${nome}\ndescription: Confere a medida da moldura antes do corte, com a tabela da oficina e o que a pessoa anotou no pedido de quem comprou.\n---\n1. ${passo}\n2. Dizer o que falta\n`;

export async function medirOsCerebros(montar: (b: Bancada) => Promise<Montado>, botao: (raiz: ParentNode, nome: string) => HTMLButtonElement | null, esperar: () => Promise<unknown>, acoes: ResultadoDaAcao[], agora: number): Promise<void> {
  const [atelie, loja] = ["/home/lia/Espaços/Ateliê", "/home/lia/Espaços/Loja"];
  const em = (raiz: string, nome: string) => `${raiz}/.agents/skills/${nome}/SKILL.md`;
  const mao = maoDeEnsaio({
    espacos: [atelie, loja],
    arquivos: { [`${loja}/Preços.md`]: "x", [em(BRAIN, "conferir-moldura")]: SKILL("conferir-moldura", "Ler a medida"), [em(BRAIN, "avisar-quem-espera")]: SKILL("avisar-quem-espera", "Escrever para lia@exemplo.invalid, ou ligar para 79 90000-0000, quando passar de R$ 1.250,00"), [em(BRAIN, "torta")]: "sem cabeçalho", [em(loja, "conferir-moldura")]: SKILL("conferir-moldura", "Ler a medida duas vezes") },
  });
  const bancada = new Bancada(mao, () => agora, undefined, async () => {});
  await bancada.abrir({ programa: "claude", pasta: BRAIN, nome: "Peça A" });
  const app = await montar(bancada);
  const peca = (s: string) => app.raiz.querySelector<HTMLElement>(s);
  const MOLDURA = "[data-regiao=lateral], .cn-pg-topo, .cn-pg-topo h1 > *, .cn-pg-abas, .cn-pg-abas > *, .cn-pg-fio, .cn-pg-barra";
  const TUDO = `${MOLDURA}, .cn-pg-barra > *, .cn-pg-linha, .cn-pg-linha > *, .cn-hb-folha, .cn-hb-folha > *, .cn-hb-folha button, .cn-hb-folha .campo`;
  const partes = (seletores: string) =>
    new Map(
      Array.from(app.raiz.querySelectorAll<HTMLElement>(seletores)).map((el) => {
        const dono = el.closest<HTMLElement>("[data-cerebro], [data-habilidade]");
        const grupo = el.closest<HTMLElement>("[data-grupo]")?.dataset.grupo ?? "";
        return [[grupo, dono?.dataset.cerebro ?? dono?.dataset.habilidade ?? "", el.className.split(" ")[0], el.tagName, el.parentElement!.className.split(" ")[0], Array.from(el.parentElement!.children).indexOf(el)].join(" "), el.getBoundingClientRect()] as const;
      }),
    );
  const medir = async (nome: string, chegou: () => unknown, fazer: () => void, seletores = TUDO) => {
    const antes = partes(seletores);
    fazer();
    for (let i = 0; i < 200 && !chegou(); i++) await new Promise((f) => setTimeout(f, 10));
    await esperar();
    if (!chegou()) throw new Error(`Os cérebros não chegaram a: ${nome}`);
    const depois = partes(seletores);
    const mexeu = [...antes].flatMap(([k, a]) => {
      const d = depois.get(k);
      return d ? [{ k, px: Math.max(Math.abs(a.x - d.x), Math.abs(a.y - d.y), Math.abs(a.width - d.width), Math.abs(a.height - d.height)) }] : [];
    });
    if (mexeu.length < 6) throw new Error(`Os cérebros só mediram ${mexeu.length} peças em: ${nome}`);
    const caixa = peca("[role=dialog]") ?? peca(".cn-miolo")!;
    const borda = caixa.getBoundingClientRect().right;
    const passou = Array.from(caixa.querySelectorAll<HTMLElement>("*")).find((el) => el.getBoundingClientRect().right > borda + 0.5);
    if (passou) throw new Error(`passa da largura em ${nome}: ${passou.tagName} ${passou.className} ${passou.textContent?.slice(0, 30)}`);
    acoes.push({ nome: `cérebros e habilidades: ${nome}`, maior: Math.max(...mexeu.map((m) => m.px)), mexeram: mexeu.filter((m) => m.px > 0).map((m) => m.k), rolagemMudou: false });
  };
  const apertar = (nome: string) => () => {
    const b = botao(peca("[role=dialog]") ?? app.raiz, nome);
    if (!b) throw new Error(`Os cérebros não têm o botão ${nome}`);
    flushSync(() => b.click());
  };
  const trocar = (seletor: string, valor: string, tipo: "change" | "input") => () => {
    const campo = peca(seletor) as HTMLSelectElement | HTMLTextAreaElement;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(campo), "value")!.set!.call(campo, valor);
    flushSync(() => campo.dispatchEvent(new Event(tipo, { bubbles: true })));
  };
  const destino = () => peca("[data-destino]")?.dataset.destino;

  apertar("Cérebros e habilidades")();
  for (let i = 0; i < 200 && !peca("[data-cerebro]"); i++) await new Promise((f) => setTimeout(f, 10));
  await medir("outra IA", () => true, apertar("Gemini"));
  await medir("foco: Abrir uma sessão", () => true, () => botao(app.raiz, "Abrir uma sessão: Pessoal")?.focus({ preventScroll: true }));
  await medir("a aba Habilidades", () => peca("[data-habilidade]"), apertar("Aba Habilidades"), MOLDURA.replace(", .cn-pg-barra", ""));
  await medir("nada com a busca", () => !peca("[data-habilidade]"), trocar("[aria-label='Procurar uma habilidade']", "nada disso", "input"), MOLDURA);
  await medir("limpar a busca", () => peca("[data-habilidade]"), trocar("[aria-label='Procurar uma habilidade']", "", "input"), MOLDURA);
  await medir("ver o que ela diz", () => peca(".cn-hb-passos"), apertar("Ver: conferir-moldura"));
  await medir("fechar", () => !peca("[role=dialog]"), apertar("Fechar"));
  await medir("a folha de instalar", () => destino() === "livre", apertar("Instalar: conferir-moldura"));
  await medir("o sim", () => !botao(app.raiz, "Instalar")?.disabled, () => flushSync(() => peca(".cn-hb-sim input")!.click()));
  await medir("outro cérebro, com uma diferente", () => destino() === "diferente", trocar("[aria-label='Em qual cérebro']", loja, "change"));
  await medir("de volta ao livre", () => destino() === "livre", trocar("[aria-label='Em qual cérebro']", atelie, "change"));
  await medir("cancelar", () => !peca("[role=dialog]"), apertar("Cancelar"));
  await medir("a folha de usar", () => peca("[data-pedido]")?.textContent, apertar("Usar: conferir-moldura"));
  await medir("uma sessão nova", () => true, apertar("Uma sessão nova com o Gemini"));
  await medir("o que mais dizer", () => peca("[data-pedido]")?.textContent?.endsWith("fim"), trocar("[aria-label='O que mais dizer']", `${"Confere também a peça que voltou da loja. ".repeat(12)}fim`, "input"));
  await medir("cancelar o uso", () => !peca("[role=dialog]"), apertar("Cancelar"));

  // Os agentes guardados: a rotina nasce pela página dela, e a habilidade que ela chama vira um agente.
  apertar("Rotinas")();
  await esperar();
  trocar("[aria-label='A rotina numa frase']", "Toda segunda às 8h, use a habilidade avisar-quem-espera", "input")();
  apertar("Fazer o rascunho")();
  apertar("Cérebros e habilidades")();
  for (let i = 0; i < 200 && !peca("[data-cerebro]"); i++) await new Promise((f) => setTimeout(f, 10));
  apertar("Aba Habilidades")();
  for (let i = 0; i < 200 && !peca("[data-agente]"); i++) await new Promise((f) => setTimeout(f, 10));
  const comMarcados = (n: number) => () => peca("[data-marcados]")?.dataset.marcados === String(n) && peca("[data-destino-do-agente=livre]");
  await medir("a folha de usar em outro cliente", comMarcados(4), apertar("Usar em outro cliente: avisar-quem-espera, Pessoal"));
  await medir("escrever no lugar de um achado", () => !botao(app.raiz, "Trocar: oficina")?.disabled, trocar("[data-achado] input", "casa", "input"));
  await medir("trocar um achado", comMarcados(3), apertar("Trocar: oficina"));
  apertar("Tirar: lia@exemplo.invalid")();
  await medir("tirar outro", comMarcados(1), apertar("Tirar: 79 90000-0000"));
  await medir("nada marcado", comMarcados(0), apertar("Tirar: R$ 1.250,00"));
  await medir("outro cliente", () => peca("[data-destino-do-agente=livre]"), trocar("[aria-label='Para qual cliente']", loja, "change"));
  await medir("o sim de quem leu", () => !botao(app.raiz, "Criar para este cliente")?.disabled, () => flushSync(() => peca(".cn-hb-sim input")!.click()));
  await medir("cancelar o agente", () => !peca("[role=dialog]"), apertar("Cancelar"));
  app.desmontar();
}
