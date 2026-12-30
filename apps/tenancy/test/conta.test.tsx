// Entrar com a conta pela tela: a mão de ensaio faz o servidor e o cofre.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FRASES, type Resposta } from "@novasce/tenancy";
import { App } from "../src/App";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { chaveDeEnsaio, maoDeEnsaio, SENHA_ERRADA, servidorDeEnsaio, type OpcoesDoEnsaio } from "../src/mao/ensaio";
import { maoDoHost } from "../src/mao/host";
import { criarHeadless, montar, type Montado } from "./montar";

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

async function cena(o: OpcoesDoEnsaio = {}, antes: (mao: ReturnType<typeof maoDeEnsaio>) => void = () => {}) {
  const mao = maoDeEnsaio(o);
  antes(mao);
  m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria()} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
  return { mao, conta: mao.ensaio.conta };
}

const pagina = () => m!.raiz.querySelector("[data-pagina]")?.getAttribute("data-pagina");
const pe = () => m!.raiz.querySelector(".conta")?.textContent;
const recado = () => m!.raiz.querySelector("[data-regiao=recado-da-conta]")?.textContent;
const campo = (nome: "email" | "senha") => m!.raiz.querySelector<HTMLInputElement>(`input[name=${nome}]`)!;
async function preencher(senha: string, email = "lia@exemplo.invalid") {
  await m!.digitar(campo("email"), email);
  await m!.digitar(campo("senha"), senha);
}

describe("entrar com a conta (A2)", () => {
  it("sem conta guardada abre na tela de entrar; entrar leva ao Agora, e a conta mostra quem é e as linhas", async () => {
    const { conta } = await cena({ semConta: true });
    expect([pagina(), pe()]).toEqual(["conta", "Entrar"]);
    expect(m!.textos()).toContain("A mesma conta do Tenancy web.");
    expect(campo("senha").type).toBe("password");
    await preencher("senha-inventada");
    await m!.clicar("Entrar");
    // O primeiro botão "Entrar" é o do pé da lateral: quem envia é o do formulário.
    await act(async () => m!.raiz.querySelector("form")!.requestSubmit());
    await m!.esperar();
    expect(pe()).toBe("Lia Pereira");
    expect(pagina()).toBe("agora");
    await m!.clicar("Lia Pereira");
    expect(m!.textos()).toContain("lia@exemplo.invalid");
    expect(Array.from(m!.raiz.querySelectorAll("[data-regiao=linhas-da-conta] li")).map((l) => l.textContent)).toEqual(["AteliêAdministrador", "LojaSócio (só leitura)"]);
    expect(conta.guardada).not.toBeNull();
    expect(conta.pedidos.filter((p) => p.url.endsWith("/auth/login"))).toHaveLength(1);
    for (const segredo of ["senha-inventada", conta.guardada!]) expect(document.documentElement.outerHTML).not.toContain(segredo);
  });

  it("com a chave guardada entra sozinho e abre no Agora", async () => {
    await cena();
    expect([pagina(), pe()]).toEqual(["agora", "Lia Pereira"]);
  });

  it("entrando, senha errada, sem rede: cada estado no mesmo lugar, e o digitado fica", async () => {
    const { conta } = await cena({ semConta: true });
    const enviar = async () => {
      await act(async () => m!.raiz.querySelector("form")!.requestSubmit());
      await m!.esperar();
    };
    await enviar();
    expect(recado()).toBe(FRASES.faltaCampo);

    await preencher(SENHA_ERRADA);
    let responder!: (r: Resposta) => void;
    conta.responder = () => new Promise((r) => (responder = r));
    await enviar();
    expect(m!.temBotao("Entrando…")).toBe(true);
    expect(campo("senha").readOnly).toBe(true);
    await enviar();
    expect(conta.pedidos).toHaveLength(1);
    await act(async () => responder({ status: 401, corpo: "{}" }));
    await m!.esperar();
    expect(recado()).toBe(FRASES.credenciais);
    expect([campo("email").value, campo("senha").value]).toEqual(["lia@exemplo.invalid", SENHA_ERRADA]);

    conta.responder = () => ({ falhaDeRede: "sem rota" });
    await enviar();
    expect(recado()).toBe(FRASES.semRede);
    conta.responder = servidorDeEnsaio;
    await m!.digitar(campo("senha"), "outra");
    await enviar();
    expect(pe()).toBe("Lia Pereira");
  });

  it("a sessão que vence avisa no pé, sem tirar a pessoa de onde está", async () => {
    const { conta } = await cena();
    await m!.clicar("Lia Pereira");
    conta.responder = () => ({ status: 401, corpo: "{}" });
    await m!.clicar("Atualizar");
    expect(recado()).toBe(FRASES.venceu);
    expect(campo("email").value).toBe("lia@exemplo.invalid");
    expect(conta.guardada).toBeNull();
    // Na tela de entrar a faixa não repete o recado; fora dela, aparece até "Depois".
    expect(m!.raiz.querySelector("[data-regiao=sessao-vencida]")).toBeNull();
    await m!.clicar("Agora não");
    expect(m!.raiz.querySelector("[data-regiao=sessao-vencida]")?.textContent).toContain("Sua sessão do Tenancy venceu.");
    await m!.clicar("Entrar de novo");
    expect(pagina()).toBe("conta");
    await m!.clicar("Ajustes");
    await m!.clicar("Depois");
    expect(m!.raiz.querySelector("[data-regiao=sessao-vencida]")).toBeNull();
  });

  it("a chave já vencida ao abrir não chama a API e fica no Agora, com a faixa", async () => {
    const { conta } = await cena({}, (mao) => (mao.ensaio.conta.guardada = chaveDeEnsaio(Date.UTC(2020, 0, 1))));
    expect(conta.pedidos).toEqual([]);
    expect(pagina()).toBe("agora");
    expect(m!.temBotao("Entrar de novo")).toBe(true);
  });

  it("sem rede ao abrir continua dentro, e a conta aparece quando a rede volta", async () => {
    const { conta } = await cena({}, (mao) => (mao.ensaio.conta.responder = () => ({ falhaDeRede: "x" })));
    expect(pe()).toBe("Conta");
    conta.responder = servidorDeEnsaio;
    await act(async () => void window.dispatchEvent(new Event("online")));
    await m!.esperar();
    expect(pe()).toBe("Lia Pereira");
  });

  it("sair apaga a chave e volta à tela de entrar, sem o e-mail de quem saiu", async () => {
    const { conta } = await cena();
    await m!.clicar("Lia Pereira");
    await m!.clicar("Sair da conta");
    expect([pe(), campo("email").value, conta.guardada]).toEqual(["Entrar", "", null]);
    expect(m!.temBotao("Entrar de novo")).toBe(false);
  });

  it("sem o endereço da API não toma a frente do Agora, e a tela diz o que falta", async () => {
    await cena({ semConta: true, semEndereco: true });
    expect(pagina()).toBe("agora");
    await m!.clicar("Entrar");
    expect(recado()).toBe(FRASES.semBase);
  });

  it("nada da senha nem da chave vai para o console", async () => {
    const vistos: unknown[] = [];
    const espias = (["log", "info", "warn", "error", "debug"] as const).map((n) => vi.spyOn(console, n).mockImplementation((...a) => void vistos.push(...a)));
    try {
      const { conta } = await cena({ semConta: true });
      for (const senha of [SENHA_ERRADA, "senha-inventada"]) {
        await preencher(senha);
        await act(async () => m!.raiz.querySelector("form")!.requestSubmit());
        await m!.esperar();
      }
      const tudo = vistos.map(String).join("\n");
      for (const segredo of [SENHA_ERRADA, "senha-inventada", conta.guardada!]) expect(tudo).not.toContain(segredo);
    } finally {
      for (const e of espias) e.mockRestore();
    }
  });
});

describe("a conta na mão de verdade", () => {
  it("o cofre vai pelos pedidos do protocolo, e a rede é a que o app deu", async () => {
    const pedidos: unknown[] = [];
    const http = { pedir: async () => ({ status: 204, corpo: "" }) };
    const mao = await maoDoHost(
      {
        tipo: "direta",
        ligar: async () => ({ protocolo: 3, sistema: "linux", home: "/home/lia", shell: "/bin/bash", brain: "/home/lia/Brain", espacos: [] }),
        async pedir(p) {
          pedidos.push(p);
          return (p.op === "cofre-ler" ? "chave" : null) as never;
        },
      },
      { abrirNoNavegador: async () => {}, copiar: async () => {}, sair: async () => {} },
      undefined,
      { baseDaApi: "https://tenancy.exemplo.invalid/api/v1", baseDoWeb: null, http },
    );
    expect(mao.conta.baseDaApi).toBe("https://tenancy.exemplo.invalid/api/v1");
    expect(mao.conta.http).toBe(http);
    expect(await mao.conta.cofre.ler()).toBe("chave");
    await mao.conta.cofre.gravar("nova");
    await mao.conta.cofre.apagar();
    expect(pedidos).toEqual([{ op: "cofre-ler" }, { op: "cofre-gravar", valor: "nova" }, { op: "cofre-apagar" }]);
  });
});
