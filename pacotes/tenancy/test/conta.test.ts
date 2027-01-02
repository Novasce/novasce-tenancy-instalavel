// Entrar com a conta, com um servidor falso e um cofre de mentira. Nenhum pedido
// sai do teste; a senha e o token são inventados aqui.
import { describe, expect, it } from "vitest";
import {
  Conta,
  FRASES,
  TODAS,
  escolhaInicial,
  escolhaValida,
  papelEfetivo,
  rotuloDoPapel,
  seletorAparece,
  type Linha,
  type Pedido,
  type Resposta,
} from "../src/index";
import { token as montar } from "./token-falso";

const BASE = "https://tenancy.exemplo.invalid/api/v1";
const AGORA = Date.parse("2026-10-28T12:00:00-03:00");
const HORA = 3_600_000;

const token = (exp: number | null) => montar(exp === null ? { sub: "lia" } : { sub: "lia", exp: exp / 1000 });

const CASA = { slug: "ATELIE", kind: "CASA", nome: "Ateliê", papel: "ADMIN" };
const LOJA = { slug: "LOJA", kind: "LINHA", nome: "Loja", papel: "SOCIO" };
const LIA = { id: "p-lia", name: "Lia Pereira", email: "lia@exemplo.invalid", role: "ADMIN", casaAccess: true, linhas: [LOJA, CASA] };

type Rota = (p: Pedido) => Resposta | Promise<Resposta>;
const envelope = (data: unknown, status = 200): Resposta => ({ status, corpo: JSON.stringify({ data, message: "ok" }) });
const erro = (status: number, message: unknown = ""): Resposta => ({ status, corpo: JSON.stringify({ message }) });

function bancada(o: { rotas?: Record<string, Rota>; guardado?: string | null; base?: string | null; lembrada?: string; cofre?: Partial<Record<"ler" | "gravar" | "apagar", () => Promise<never>>> } = {}) {
  const pedidos: Pedido[] = [];
  const relogio = { agora: AGORA };
  const cofre = { valor: o.guardado ?? null, passos: [] as string[] };
  const lembranca = { valor: o.lembrada ?? null };
  const rotas: Record<string, Rota> = {
    "POST /auth/login": () => envelope({ token: token(AGORA + 8 * HORA) }),
    "GET /auth/me": () => envelope(LIA),
    "GET /lines/minhas": () => envelope(LIA.linhas),
    "GET /tasks": () => envelope([]),
    ...o.rotas,
  };
  const conta = new Conta(
    {
      baseDaApi: o.base === undefined ? BASE : o.base,
      http: {
        async pedir(p) {
          pedidos.push(p);
          const rota = rotas[`${p.metodo} ${p.url.slice(BASE.length)}`];
          return rota ? rota(p) : erro(404);
        },
      },
      cofre: {
        async ler() {
          cofre.passos.push("ler");
          return o.cofre?.ler ? o.cofre.ler() : cofre.valor;
        },
        async gravar(v) {
          cofre.passos.push("gravar");
          if (o.cofre?.gravar) await o.cofre.gravar();
          cofre.valor = v;
        },
        async apagar() {
          cofre.passos.push("apagar");
          if (o.cofre?.apagar) await o.cofre.apagar();
          cofre.valor = null;
        },
      },
      lembranca: { ler: () => lembranca.valor, gravar: (v) => void (lembranca.valor = v) },
    },
    () => relogio.agora,
  );
  return { conta, pedidos, cofre, relogio, lembranca, rotas };
}

const rotasDe = (ps: Pedido[]) => ps.map((p) => `${p.metodo} ${p.url.slice(BASE.length)}`);

describe("entrar", () => {
  it("login, chave no cofre, quem é e as linhas, com a Casa primeiro", async () => {
    const b = bancada();
    await b.conta.abrir();
    expect(b.conta.ver()).toMatchObject({ fase: "fora", venceu: false, recado: null });
    const fases: string[] = [];
    b.conta.ouvir(() => fases.push(b.conta.ver().fase));
    await b.conta.entrar("  lia@exemplo.invalid ", "senha-inventada");
    expect(fases[0]).toBe("entrando");
    expect(b.conta.ver()).toMatchObject({ fase: "dentro", recado: null, avisoDoCofre: null, eu: { nome: "Lia Pereira" }, escolha: TODAS });
    expect(b.conta.ver().linhas.map((l) => l.slug)).toEqual(["ATELIE", "LOJA"]);
    expect(rotasDe(b.pedidos)).toEqual(["POST /auth/login", "GET /auth/me"]);
    const [login, eu] = b.pedidos;
    expect(JSON.parse(login.corpo!)).toEqual({ email: "lia@exemplo.invalid", password: "senha-inventada" });
    expect(login.cabecalhos.Authorization).toBeUndefined();
    expect(eu.cabecalhos).toEqual({ Authorization: `Bearer ${b.cofre.valor}` });
  });

  it("a senha e a chave não ficam no retrato que a tela lê", async () => {
    const b = bancada();
    await b.conta.entrar("lia@exemplo.invalid", "senha-inventada");
    const retrato = JSON.stringify(b.conta.ver());
    expect(retrato).not.toContain("senha-inventada");
    expect(retrato).not.toContain(b.cofre.valor!);
    expect(JSON.stringify(b.conta)).not.toContain("senha-inventada");
  });

  it("sem e-mail ou senha, nada sai", async () => {
    const b = bancada();
    await b.conta.abrir();
    await b.conta.entrar("  ", "x");
    await b.conta.entrar("lia@exemplo.invalid", "");
    expect(b.conta.ver().recado).toBe(FRASES.faltaCampo);
    expect(b.pedidos).toEqual([]);
  });

  const falhas: [string, Rota, string][] = [
    ["401 é e-mail ou senha errados", () => erro(401, "Unauthorized"), FRASES.credenciais],
    ["403 é conta desativada", () => erro(403), FRASES.desativada],
    ["423 leva a frase da API", () => erro(423, "Espere 15 minutos."), "Espere 15 minutos."],
    ["423 sem frase", () => erro(423), FRASES.muitas],
    ["sem rede", () => ({ falhaDeRede: "prazo" }), FRASES.semRede],
    ["500 não mostra o corpo", () => erro(500, "pilha interna"), "O Tenancy está com problema agora (erro 500). Tente de novo daqui a pouco."],
    ["login sem a chave", () => envelope({}), FRASES.semToken],
    ["corpo que não é JSON", () => ({ status: 200, corpo: "<html>" }), FRASES.semToken],
    ["chave sem prazo", () => envelope({ token: token(null) }), FRASES.semPrazo],
    ["chave já vencida", () => envelope({ token: token(AGORA - 1) }), FRASES.jaVencida],
  ];
  for (const [nome, rota, frase] of falhas) {
    it(`${nome}: fica fora, com a frase, e o cofre não muda`, async () => {
      const b = bancada({ rotas: { "POST /auth/login": rota } });
      await b.conta.abrir();
      await b.conta.entrar("lia@exemplo.invalid", "senha-inventada");
      expect(b.conta.ver()).toMatchObject({ fase: "fora", recado: frase, eu: null, venceu: false });
      expect(b.cofre.passos).toEqual(["ler"]);
      // Dá para tentar de novo.
      b.rotas["POST /auth/login"] = () => envelope({ token: token(AGORA + HORA) });
      await b.conta.entrar("lia@exemplo.invalid", "outra-inventada");
      expect(b.conta.ver()).toMatchObject({ fase: "dentro", recado: null, semRede: false });
    });
  }

  it("dois cliques fazem um login só", async () => {
    const b = bancada();
    await Promise.all([b.conta.entrar("lia@exemplo.invalid", "x"), b.conta.entrar("lia@exemplo.invalid", "x")]);
    expect(rotasDe(b.pedidos).filter((r) => r === "POST /auth/login")).toHaveLength(1);
  });

  it("sem o endereço da API, diz isso e nem lê o cofre", async () => {
    const b = bancada({ base: null });
    await b.conta.abrir();
    await b.conta.entrar("lia@exemplo.invalid", "x");
    expect(b.conta.temEndereco).toBe(false);
    expect(b.conta.ver()).toMatchObject({ fase: "fora", recado: FRASES.semBase });
    expect([b.pedidos, b.cofre.passos]).toEqual([[], []]);
  });

  it("o cofre que não guarda não impede de entrar, e a pessoa fica sabendo", async () => {
    const b = bancada({ cofre: { gravar: () => Promise.reject(new Error("trancado")) } });
    await b.conta.entrar("lia@exemplo.invalid", "x");
    expect(b.conta.ver()).toMatchObject({ fase: "dentro", avisoDoCofre: FRASES.cofreNaoGuardou, eu: { id: "p-lia" } });
  });
});

describe("a sessão guardada", () => {
  it("chave no prazo entra sem digitar; abrir duas vezes lê uma", async () => {
    const b = bancada({ guardado: token(AGORA + HORA) });
    expect(b.conta.ver().fase).toBe("conferindo");
    await Promise.all([b.conta.abrir(), b.conta.abrir()]);
    expect(b.conta.ver()).toMatchObject({ fase: "dentro", eu: { id: "p-lia" } });
    expect(b.cofre.passos).toEqual(["ler"]);
    expect(rotasDe(b.pedidos)).toEqual(["GET /auth/me"]);
  });

  it("chave vencida não chama a API: pede para entrar de novo e sai do cofre", async () => {
    const b = bancada({ guardado: token(AGORA) });
    await b.conta.abrir();
    expect(b.conta.ver()).toMatchObject({ fase: "fora", venceu: true, recado: FRASES.venceu });
    expect(b.pedidos).toEqual([]);
    expect(b.cofre.valor).toBeNull();
  });

  it("o que não é uma chave não entra", async () => {
    const b = bancada({ guardado: "qualquer coisa" });
    await b.conta.abrir();
    expect(b.conta.ver()).toMatchObject({ fase: "fora", venceu: false });
  });

  it("o cofre que não abre leva à tela de entrar, com o aviso", async () => {
    const b = bancada({ cofre: { ler: () => Promise.reject(new Error("trancado")) } });
    await b.conta.abrir();
    expect(b.conta.ver()).toMatchObject({ fase: "fora", avisoDoCofre: FRASES.cofreNaoLeu });
  });

  it("sem rede ao abrir, continua dentro; quando a rede volta, a conta aparece", async () => {
    const b = bancada({ guardado: token(AGORA + HORA), rotas: { "GET /auth/me": () => ({ falhaDeRede: "sem rota" }) } });
    await b.conta.abrir();
    expect(b.conta.ver()).toMatchObject({ fase: "dentro", semRede: true, eu: null, recado: FRASES.semRede });
    expect(b.cofre.valor).not.toBeNull();
    b.rotas["GET /auth/me"] = () => envelope(LIA);
    await b.conta.atualizar();
    expect(b.conta.ver()).toMatchObject({ semRede: false, recado: null, eu: { id: "p-lia" } });
  });
});

describe("a sessão que vence", () => {
  const dentro = async (rotas: Record<string, Rota> = {}) => {
    const b = bancada({ guardado: token(AGORA + HORA), rotas });
    await b.conta.abrir();
    return b;
  };

  it("401 vence a sessão, limpa a conta e apaga a chave do cofre", async () => {
    const b = await dentro({ "GET /tasks": () => erro(401) });
    expect(await b.conta.pedir("GET", "/tasks")).toEqual({ tipo: "sessao-vencida" });
    expect(b.conta.ver()).toMatchObject({ fase: "fora", venceu: true, eu: null, linhas: [], recado: FRASES.venceu });
    expect(b.cofre.valor).toBeNull();
    const antes = b.pedidos.length;
    expect(await b.conta.pedir("GET", "/tasks")).toEqual({ tipo: "sessao-vencida" });
    expect(b.pedidos).toHaveLength(antes);
    await b.conta.entrar("lia@exemplo.invalid", "x");
    expect(b.conta.ver()).toMatchObject({ fase: "dentro", venceu: false, recado: null });
  });

  it("passou do exp, o pedido nem sai", async () => {
    const b = await dentro();
    b.relogio.agora += HORA;
    const antes = b.pedidos.length;
    expect(await b.conta.pedir("GET", "/tasks")).toEqual({ tipo: "sessao-vencida" });
    expect(b.pedidos).toHaveLength(antes);
    expect(b.conta.ver().venceu).toBe(true);
  });

  it("403 não desloga, nem no /auth/me", async () => {
    const b = await dentro({ "GET /tasks": () => erro(403) });
    expect(await b.conta.pedir("GET", "/tasks")).toEqual({ tipo: "sem-acesso" });
    b.rotas["GET /tasks"] = () => ({ status: 403, corpo: '{"message":"Forbidden","code":"MODULO_DESLIGADO"}' });
    expect(await b.conta.pedir("GET", "/tasks")).toEqual({ tipo: "sem-acesso", codigo: "MODULO_DESLIGADO" });
    expect(b.conta.ver()).toMatchObject({ fase: "dentro", venceu: false, eu: { id: "p-lia" } });
    b.rotas["GET /auth/me"] = () => erro(403);
    await b.conta.atualizar();
    expect(b.conta.ver().fase).toBe("dentro");
    expect(b.cofre.valor).not.toBeNull();
  });

  it("o 401 de uma sessão que já saiu não derruba a nova", async () => {
    let responder!: (r: Resposta) => void;
    const b = await dentro({ "GET /tasks": () => new Promise((r) => (responder = r)) });
    const velho = b.conta.pedir("GET", "/tasks");
    await Promise.resolve();
    await b.conta.sair();
    b.rotas["POST /auth/login"] = () => envelope({ token: token(AGORA + 9 * HORA) });
    await b.conta.entrar("lia@exemplo.invalid", "x");
    responder(erro(401));
    expect(await velho).toEqual({ tipo: "sem-sessao" });
    expect(b.conta.ver()).toMatchObject({ fase: "dentro", venceu: false });
    expect(b.cofre.valor).not.toBeNull();
  });
});

describe("sair", () => {
  it("limpa tudo e apaga do cofre, depois do gravar que ainda corria", async () => {
    let soltar!: () => void;
    const b = bancada();
    const gravar = b.cofre;
    const conta = new Conta(
      {
        baseDaApi: BASE,
        http: { pedir: async (p) => (p.url.endsWith("/auth/login") ? envelope({ token: token(AGORA + HORA) }) : envelope(LIA)) },
        cofre: {
          ler: async () => null,
          gravar: async (v) => {
            await new Promise<void>((r) => (soltar = r));
            gravar.valor = v;
          },
          apagar: async () => void (gravar.valor = null),
        },
      },
      () => AGORA,
    );
    const entrando = conta.entrar("lia@exemplo.invalid", "x");
    while (!conta.ver().eu) await Promise.resolve();
    const saindo = conta.sair();
    expect(conta.ver()).toMatchObject({ fase: "fora", eu: null, venceu: false });
    soltar();
    await Promise.all([entrando, saindo]);
    expect(gravar.valor).toBeNull();
    expect(conta.ver()).toMatchObject({ fase: "fora", eu: null });
  });

  it("o cofre que não apaga não fica calado", async () => {
    const b = bancada({ guardado: token(AGORA + HORA), cofre: { apagar: () => Promise.reject(new Error("trancado")) } });
    await b.conta.abrir();
    await b.conta.sair();
    expect(b.conta.ver()).toMatchObject({ fase: "fora", avisoDoCofre: FRASES.cofreNaoApagou });
  });
});

describe("as linhas", () => {
  it("X-Linha só nas rotas por linha, com a escolha da pessoa", async () => {
    const b = bancada({ guardado: token(AGORA + HORA) });
    await b.conta.abrir();
    await b.conta.pedir("GET", "/tasks");
    b.conta.escolher("LOJA");
    await b.conta.pedir("GET", "/tasks");
    await b.conta.atualizarLinhas();
    await b.conta.atualizar();
    expect(b.pedidos.map((p) => [p.url.slice(BASE.length), p.cabecalhos["X-Linha"]])).toEqual([
      ["/auth/me", undefined],
      ["/tasks", "todas"],
      ["/tasks", "LOJA"],
      ["/lines/minhas", undefined],
      ["/auth/me", undefined],
    ]);
    expect(b.conta.ver().escolha).toBe("LOJA");
  });

  it("a escolha é da pessoa e cai quando ela perde a linha", async () => {
    const guardado = token(AGORA + HORA);
    const minha = bancada({ guardado, lembrada: "p-lia.LOJA" });
    await minha.conta.abrir();
    expect(minha.conta.ver().escolha).toBe("LOJA");
    minha.rotas["GET /lines/minhas"] = () => envelope([CASA]);
    await minha.conta.atualizarLinhas();
    expect(minha.conta.ver()).toMatchObject({ escolha: "ATELIE", linhas: [{ slug: "ATELIE" }] });
    const deOutra = bancada({ guardado, lembrada: "p-outra.LOJA" });
    await deOutra.conta.abrir();
    expect(deOutra.conta.ver().escolha).toBe(TODAS);
  });

  it("a Casa some sem casaAccess, e a conta sem linha nenhuma diz isso", async () => {
    const b = bancada({ guardado: token(AGORA + HORA), rotas: { "GET /auth/me": () => envelope({ ...LIA, casaAccess: false }) } });
    await b.conta.abrir();
    expect(b.conta.ver().linhas.map((l) => l.slug)).toEqual(["LOJA"]);
    b.rotas["GET /auth/me"] = () => envelope({ ...LIA, casaAccess: false, linhas: [] });
    await b.conta.atualizar();
    expect(b.conta.ver()).toMatchObject({ fase: "dentro", recado: FRASES.semLinha });
  });

  it("resposta fora do formato não vira conta inventada", async () => {
    const b = bancada({ guardado: token(AGORA + HORA), rotas: { "GET /auth/me": () => envelope({ id: 7 }) } });
    await b.conta.abrir();
    expect(b.conta.ver()).toMatchObject({ fase: "dentro", eu: null, recado: FRASES.formato });
  });

  it("escolha, seletor e papel: Todas reúne acessos e não soma poderes", () => {
    const eu = { id: "p", casaAccess: false, linhas: [CASA, LOJA, { slug: "SOLTA", nome: "Solta", produtos: ["x"] }] as Linha[] };
    expect([seletorAparece([LOJA]), seletorAparece([LOJA, CASA])]).toEqual([false, true]);
    expect([escolhaInicial([LOJA]), escolhaInicial([LOJA, CASA]), escolhaValida("FOI", [LOJA, CASA])]).toEqual(["LOJA", TODAS, TODAS]);
    expect([papelEfetivo(eu, TODAS), papelEfetivo(eu, "LOJA"), papelEfetivo(eu, "ATELIE"), papelEfetivo(eu, "SOLTA")]).toEqual(["por-registro", "SOCIO", "nenhum", "por-produto"]);
    expect([rotuloDoPapel(CASA), rotuloDoPapel({ ...CASA, papel: "NOVO" }), rotuloDoPapel(eu.linhas[2])]).toEqual(["Administrador", "Papel a conferir", "Acesso por produto"]);
  });
});

describe("o pedido cru, com a prova deste computador", () => {
  const ROTA = "GET /os/esta-maquina/sessoes";
  const pedir = (b: ReturnType<typeof bancada>) => b.conta.pedirCru("GET", "/os/esta-maquina/sessoes", { tokenDaMaquina: "da-maquina" });
  const dentro = async (rota: Rota) => {
    const b = bancada({ rotas: { [ROTA]: rota } });
    await b.conta.entrar("lia@exemplo.invalid", "inventada");
    return b;
  };

  it("leva as duas provas, e devolve o corpo do erro", async () => {
    const b = await dentro(() => erro(409, "já resolvido"));
    expect(await pedir(b)).toEqual({ tipo: "veio", status: 409, corpo: JSON.stringify({ message: "já resolvido" }) });
    const p = b.pedidos.at(-1)!;
    expect([p.cabecalhos.Authorization?.startsWith("Bearer "), p.cabecalhos["X-Maquina-Token"]]).toEqual([true, "da-maquina"]);
    expect(b.pedidos.slice(0, -1).some((x) => "X-Maquina-Token" in x.cabecalhos)).toBe(false);
  });

  it("o 403 não desloga, o 401 vence a sessão, e sem ninguém dentro nada sai", async () => {
    const b = await dentro(() => erro(403));
    expect(await pedir(b)).toMatchObject({ tipo: "veio", status: 403 });
    b.rotas[ROTA] = () => erro(401);
    expect(await pedir(b)).toEqual({ tipo: "sem-sessao" });
    const quantos = b.pedidos.length;
    expect(await pedir(b)).toEqual({ tipo: "sem-sessao" });
    expect(b.pedidos.length).toBe(quantos);
  });
});
