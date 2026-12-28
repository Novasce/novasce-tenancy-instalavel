import { describe, expect, it } from "vitest";
import { duracao, encerrar, lerTela, linhaDoOrfao, type MaoDeProcessos, normalizar, orfaos, planoDeSinais, type Processo, protegidos, sessaoJaAberta, trabalhoForaDaMain } from "../src/index";

describe("bordas das sessões", () => {
  it("linhas vazias abaixo do rodapé não tiram a caixa da janela", () => {
    const tela = ["⏺ ok", "", "──────", "❯ ", "──────", "  ? for shortcuts", ...Array(15).fill("")].join("\n");
    expect(lerTela(tela).caixa).not.toBeNull();
  });

  it("raiz que já tinha saído não leva a sessão de um pid reaproveitado", async () => {
    // 200 morreu antes de começar; um processo novo da sessão 200 não é alvo.
    const tabela: Processo[] = [
      { pid: 100, ppid: 1, pgid: 100, sid: 100, inicio: "a" },
      { pid: 201, ppid: 1, pgid: 201, sid: 200, inicio: "c" },
    ];
    const sinais: string[] = [];
    let vivos = [...tabela];
    const mao: MaoDeProcessos = {
      tabela: () => vivos,
      sinalAoGrupo: (g, s) => {
        sinais.push(`${g}:${s}`);
        vivos = vivos.filter((p) => p.pgid !== g);
      },
      sinalAoPid: (pid, s) => {
        sinais.push(`${pid}:${s}`);
        vivos = vivos.filter((p) => p.pid !== pid);
      },
      esperar: async () => {},
    };
    const r = await encerrar([{ pid: 100, inicio: "a" }, { pid: 200, inicio: "b" }], mao, { protegidos: new Set(), grupoDoApp: 50, pidDoApp: 50 });
    expect(sinais).toEqual(["100:HUP", "100:TERM"]);
    expect(r.alvos).toBe(1);
  });

  it("Codex: o detalhe abaixo do giro não esconde o trabalho, e a fala que cita a frase não conta", () => {
    const rodape = ["", "› Ask Codex to do anything", "", "  modelo · ~/pasta", "  ? for shortcuts"];
    expect(lerTela(["• Working (2s • esc to interrupt)", "  └ Lendo o plano", ...rodape].join("\n")).rodape).toBe("trabalhando");
    expect(lerTela(["• Aperte esc to interrupt para parar.", ...rodape].join("\n")).rodape).toBe("nenhum");
  });

  it("grupo com o líder morto recebe o sinal pid a pid", () => {
    const filho: Processo = { pid: 210, ppid: 1, pgid: 200, sid: 100, inicio: "b" };
    const raiz: Processo = { pid: 100, ppid: 50, pgid: 100, sid: 100, inicio: "a" };
    expect(planoDeSinais([raiz, filho], new Set(), 50, 50)).toEqual({ grupos: [100], avulsos: [210] });
  });

  it("no Linux quem adota o órfão é o systemd da pessoa, e a hora vem à parte do início", () => {
    const tabela: Processo[] = [
      { pid: 1, ppid: 0, pgid: 1, sid: 1, inicio: "b+1", argv: ["/usr/lib/systemd/systemd"] },
      { pid: 900, ppid: 1, pgid: 900, sid: 900, inicio: "b+2", argv: ["/usr/lib/systemd/systemd", "--user"] },
      { pid: 950, ppid: 900, pgid: 950, sid: 950, inicio: "b+3", argv: ["novasce-tenancy"] },
      { pid: 1000, ppid: 900, pgid: 1000, sid: 1000, inicio: "b+4", comecouEm: 1_793_000_000_000, argv: ["claude"], ambiente: { TENANCY_SESSAO: "s1" }, mb: 80 },
      // Filho de um terminal vivo: não é órfão, mesmo com a marca.
      { pid: 1100, ppid: 950, pgid: 1100, sid: 1100, inicio: "b+5", argv: ["claude"], ambiente: { TENANCY_SESSAO: "s2" } },
    ];
    const achados = orfaos(tabela, protegidos(950, tabela), { marca: "TENANCY_SESSAO", pacoteDoApp: "com.novasce.Tenancy" });
    expect(achados.map((o) => o.raiz)).toEqual([1000]);
    expect(linhaDoOrfao(achados[0], 1_793_000_000_000 + 3_600_000)).toBe("claude · há 1 h · 80 MB");
  });

  it("no Windows a barra e a caixa do disco não mudam a pasta", () => {
    expect(normalizar("C:\\Users\\Lia Pereira\\Brain\\", "C:\\Users\\Lia Pereira")).toBe("c:/Users/Lia Pereira/Brain");
    expect(normalizar("~\\Brain", "C:\\Users\\Lia Pereira")).toBe("c:/Users/Lia Pereira/Brain");
    expect(
      sessaoJaAberta({
        pasta: "c:/Users/Lia Pereira/Brain",
        temGit: true,
        abertas: [{ pasta: "C:\\Users\\Lia Pereira\\Brain", programa: "claude", desde: "2026-10-28T08:00:00-03:00", viva: true }],
        espacos: ["C:\\Users\\Lia Pereira\\Brain"],
        home: "C:\\Users\\Lia Pereira",
      }),
    ).toBeNull();
  });

  it("trabalho fora da main vem do mais novo para o mais antigo", () => {
    const r = trabalhoForaDaMain(
      [
        { nome: "sessao-1-2026-10-27", commitsForaDaMain: 1, data: 100 },
        { nome: "sessao-2-2026-10-28", commitsForaDaMain: 2, data: 300 },
        { nome: "sessao-3-2026-10-28", commitsForaDaMain: 1, data: 200 },
      ],
      [],
    );
    expect(r.lista.map((b) => b.nome)).toEqual(["sessao-2-2026-10-28", "sessao-3-2026-10-28", "sessao-1-2026-10-27"]);
  });

  it("duração nunca fica negativa", () => {
    expect(duracao(-3)).toBe("0 s");
    expect(duracao(3 * 3600 + 5 * 60)).toBe("3 h 05");
  });
});
