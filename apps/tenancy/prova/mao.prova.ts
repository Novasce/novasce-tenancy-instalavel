// A Bancada sobre o ajudante de verdade (`maos-host servir`), numa casa
// temporária: bash, git, sinais, arquivos e CLIs de mentira no PATH.
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, statSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { Terminal } from "@xterm/headless";
import { orfaos } from "@novasce/sessoes";
import { contar, fraseDoCusto, LeituraDoRelatorio, limitesDaConta, periodoDe } from "@novasce/relatorio";
import { Caderno, type Folha } from "@novasce/notas";
import { abrirPasta, conferenciaFeita, copiarPrompt, desfazerEnviei, desfazerResposta, enviei, fecharEnvio, gravarResposta, listarEnvios, listarParaContinuar } from "@novasce/pastas";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bancada, MARCA } from "../src/bancada/bancada";
import { contaNova, prepararConta } from "../src/bancada/contas";
import { oQueDeixou } from "../src/bancada/deixou";
import { gravarTema, pastasDoTema, tirarTema } from "../src/bancada/tema-das-ferramentas";
import { abrirEmWorktree, abrirPR, listarForaDaMain, mesclar, perguntaDeWorktree, verCommits } from "../src/bancada/guardas";
import { protegidosDoHost } from "../src/bancada/processos";
import { revogar } from "../src/bancada/regras";
import { Telas } from "../src/bancada/telas";
import type { TerminalDaTela } from "../src/bancada/terminal";
import { ultimasLinhas } from "../src/bancada/tela";
import { maoDoHost, type EventoDaMao, type Lugar } from "../src/mao/host";
import type { MaoDoHost } from "../src/mao/tipos";

const AJUDANTE = resolve(process.env.MAOS_HOST ?? "../../target/debug/maos-host");
let casa = "";
let filho: ChildProcess;
let mao: MaoDoHost;
let telas: Telas;
let b: Bancada;
const quedas: string[] = [];

const git = (pasta: string, ...a: string[]) => execFileSync("git", a, { cwd: pasta, encoding: "utf8", env: { ...process.env, HOME: casa, GIT_AUTHOR_NAME: "Lia", GIT_AUTHOR_EMAIL: "lia@exemplo.invalid", GIT_COMMITTER_NAME: "Lia", GIT_COMMITTER_EMAIL: "lia@exemplo.invalid" } });
const cli = (nome: string, texto: string) => {
  writeFileSync(join(casa, ".local/bin", nome), `#!/bin/bash\n${texto}\n`);
  chmodSync(join(casa, ".local/bin", nome), 0o755);
};

async function subir(): Promise<MaoDoHost> {
  const env = { ...process.env, HOME: casa, SHELL: "/bin/bash", CLAUDECODE: "1", GIT_AUTHOR_NAME: "Lia", GIT_AUTHOR_EMAIL: "lia@exemplo.invalid", GIT_COMMITTER_NAME: "Lia", GIT_COMMITTER_EMAIL: "lia@exemplo.invalid" };
  filho = spawn(AJUDANTE, ["servir"], { env, stdio: ["pipe", "pipe", "inherit"] });
  const esperando = new Map<number, { sim(v: unknown): void; nao(e: Error): void }>();
  let ouvir: (e: EventoDaMao) => void = () => {};
  let n = 0;
  const linhas = createInterface({ input: filho.stdout! });
  linhas.on("line", (l) => {
    const v = JSON.parse(l);
    if (v.evento) return ouvir(v);
    const q = esperando.get(v.n);
    esperando.delete(v.n);
    if (v.erro !== undefined) q?.nao(new Error(v.erro));
    else q?.sim(v.ok);
  });
  linhas.on("close", () => ouvir({ evento: "mao-caiu", motivo: "o ajudante do sistema parou" }));
  const pedir = <T,>(p: object) =>
    new Promise<T>((sim, nao) => {
      esperando.set(++n, { sim: sim as (v: unknown) => void, nao });
      filho.stdin!.write(JSON.stringify({ n, ...p }) + "\n");
    });
  return maoDoHost(
    { tipo: "ajudante", ligar: (f) => ((ouvir = f), pedir<Lugar>({ op: "lugar" })), pedir },
    { abrirNoNavegador: async () => {}, copiar: async () => {}, sair: async () => {} },
    (m) => quedas.push(m),
  );
}

const criar = () => {
  const t = new Terminal({ cols: 80, rows: 24, allowProposedApi: true, scrollback: 10_000 });
  return Object.assign(t, { abrirEm() {}, focus() {}, ajustar: () => ({ colunas: 132, linhas: 40 }) }) as unknown as TerminalDaTela;
};

async function ate(o: string, f: () => unknown, ms = 10_000) {
  const fim = Date.now() + ms;
  while (!(await f())) {
    if (Date.now() > fim) throw new Error(`não aconteceu em ${ms} ms: ${o}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}
const noWorktree = async (o: Parameters<typeof abrirEmWorktree>[1]) => {
  const s = await abrirEmWorktree(b, o);
  if ("erro" in s) throw new Error(s.erro);
  return s;
};
const telaDe = (id: string) => ultimasLinhas(telas.painel(id)!, 40);

beforeEach(async () => {
  casa = realpathSync(mkdtempSync(join(tmpdir(), "casa da Lia ")));
  mkdirSync(join(casa, ".local/bin"), { recursive: true });
  writeFileSync(join(casa, ".profile"), 'PATH="$HOME/.local/bin:$PATH"\nPS1="$ "\n');
  mkdirSync(join(casa, "Brain/continuar/a-continuar/2026-10-28 Ateliê - peça A"), { recursive: true });
  writeFileSync(join(casa, "Brain/continuar/a-continuar/2026-10-28 Ateliê - peça A/prompt.txt"), "Siga.\n");
  mkdirSync(join(casa, "Brain/repos/atelie-site"), { recursive: true });
  const repo = join(casa, "Brain/repos/atelie-site");
  git(repo, "init", "-q", "-b", "main");
  git(repo, "-c", "user.name=Lia", "-c", "user.email=lia@exemplo.invalid", "commit", "-q", "--allow-empty", "-m", "Primeiro");
  mao = await subir();
  b = new Bancada(mao);
  telas = new Telas(b, criar, () => false);
  quedas.length = 0;
});

afterEach(async () => {
  filho.stdin!.end();
  await new Promise((r) => (filho.exitCode !== null || filho.signalCode ? r(null) : filho.once("exit", r)));
  rmSync(casa, { recursive: true, force: true });
});

describe("a Bancada sobre o ajudante de verdade", () => {
  it("a sessão abre no shell da pessoa, com a marca, sem o ambiente do Claude de fora, e a tela manda o tamanho", async () => {
    const s = await b.abrir({ programa: "shell", pasta: join(casa, "Brain") });
    telas.ajustar(s.terminal!.id);
    await mao.terminal.escrever(s.terminal!.id, 'echo "M=$TENANCY_SESSAO C=[$CLAUDECODE] T=$(stty size) ação ❯ F-$((1+1))"\n');
    await ate("a resposta do shell", () => telaDe(s.terminal!.id).includes("F-2"));
    expect(telaDe(s.terminal!.id)).toContain(`M=${s.id} C=[] T=40 132 ação ❯ F-2`);
    await mao.terminal.escrever(s.terminal!.id, "exit 5\n");
    await ate("a saída", () => s.terminal === null);
    expect(s.codigoDeSaida).toBe(5);
  });

  it("Desta sessão com o git de verdade: só o arquivo que nasceu depois, com acento, solto ou já num commit", async () => {
    const repo = join(casa, "Brain/repos/atelie-site");
    writeFileSync(join(repo, "já estava.html"), "x");
    cli("claude", "echo pronta; read x");
    b.anotar = true;
    const s = await b.abrir({ programa: "claude", pasta: repo });
    expect(await oQueDeixou(mao, s)).toEqual({ mandar: [], olhar: [], continuar: [], juntar: null });
    mkdirSync(join(repo, "peças novas"));
    writeFileSync(join(repo, "peças novas/a moldura.pdf"), "x");
    writeFileSync(join(repo, "peças novas/código.ts"), "x");
    writeFileSync(join(repo, "página.html"), "x");
    git(repo, "add", "página.html");
    git(repo, "commit", "-q", "-m", "A página");
    mkdirSync(join(casa, "Brain/envios/a-enviar/2026-12-31 Ana Luz - a peça"), { recursive: true });
    expect(await oQueDeixou(mao, s)).toEqual({ mandar: ["2026-12-31 Ana Luz - a peça"], olhar: ["página.html", "peças novas/a moldura.pdf"], continuar: [], juntar: null });
    await b.encerrar([s.id]);
  });

  it("dez mil linhas chegam inteiras e na ordem", async () => {
    const s = await b.abrir({ programa: "comando", pasta: casa, comando: "seq 1 10000; read x" });
    await ate("a última linha", () => telaDe(s.terminal!.id).includes("10000"));
    const buffer = (telas.painel(s.terminal!.id) as unknown as Terminal).buffer.active;
    const linhas = Array.from({ length: buffer.length }, (_, y) => buffer.getLine(y)!.translateToString(true)).filter(Boolean);
    expect(linhas).toEqual(Array.from({ length: 10_000 }, (_, i) => String(i + 1)));
  });

  it("CP-PRC-02 de verdade: quem ignora HUP e TERM sai com KILL depois de 3 s, com os filhos", async () => {
    const s = await b.abrir({ programa: "comando", pasta: casa, comando: "trap '' HUP TERM; setsid sleep 300 & sleep 300 & echo TEIMOSO; while :; do sleep 1; done" });
    await ate("a árvore", () => telaDe(s.terminal!.id).includes("TEIMOSO"));
    const antes = (await mao.processos.tabela()).filter((p) => p.ambiente?.[MARCA] === s.id);
    expect(antes.length).toBeGreaterThanOrEqual(3);
    const t0 = Date.now();
    await b.encerrar([s.id]);
    const levou = Date.now() - t0;
    expect(levou).toBeGreaterThanOrEqual(3000);
    expect(levou).toBeLessThan(4000);
    expect((await mao.processos.tabela()).filter((p) => p.ambiente?.[MARCA] === s.id)).toEqual([]);
    expect(b.recadoAtual?.erro ?? false).toBe(false);
  });

  it("grupo com o líder morto também sai", async () => {
    const s = await b.abrir({ programa: "shell", pasta: casa });
    await mao.terminal.escrever(s.terminal!.id, "true | nohup sleep 300 >/dev/null 2>&1 & sleep 0.3; echo F-$((1+1))\n");
    await ate("o shell", () => telaDe(s.terminal!.id).includes("F-2"));
    const tabela = await mao.processos.tabela();
    const solto = tabela.find((p) => p.argv?.[0] === "sleep" && p.ambiente?.[MARCA] === s.id)!;
    expect(tabela.some((p) => p.pid === solto.pgid)).toBe(false);
    await b.encerrar([s.id]);
    expect((await mao.processos.tabela()).some((p) => p.pid === solto.pid)).toBe(false);
    expect(b.recadoAtual?.erro ?? false).toBe(false);
  });

  it("pedido maior do que o sistema entrega diz por quê, em vez de abrir e fechar", async () => {
    cli("claude", "sleep 60");
    await expect(b.abrir({ programa: "claude", pasta: casa, opcoes: ["x".repeat(200_000)] })).rejects.toThrow("128 KB");
    const s = await b.abrir({ programa: "claude", pasta: casa, opcoes: ["x".repeat(120_000)] });
    await new Promise((r) => setTimeout(r, 300));
    expect(s.terminal).not.toBeNull();
  });

  it("CP-PRC-03 de verdade: o que seguiu vivo de outra abertura é achado como órfão", async () => {
    cli("claude", 'trap "" HUP TERM; echo PRONTO; while :; do sleep 1; done');
    const s = await b.abrir({ programa: "claude", pasta: casa });
    await ate("a CLI", () => telaDe(s.terminal!.id).includes("PRONTO"));
    const pid = s.terminal!.pid;
    filho.kill("SIGKILL");
    await ate("a queda", () => s.terminal === null);
    expect(quedas).toEqual(["o ajudante do sistema parou"]);
    mao = await subir();
    // O script começa por `/bin/bash .../claude`: o app só reconhece a CLI pelo nome dela.
    const tabela = (await mao.processos.tabela()).map((p) => (p.pid === pid ? { ...p, argv: ["claude"] } : p));
    const orfao = tabela.find((p) => p.pid === pid)!;
    // Aqui quem adota pode não ser o 1 (contêiner): a regra do systemd tem teste próprio.
    const achados = orfaos(tabela.map((p) => (p.pid === pid ? { ...p, ppid: 1 } : p)), await protegidosDoHost(mao), { marca: MARCA, pacoteDoApp: "com.novasce.Tenancy" });
    expect(achados.map((o) => o.raiz)).toEqual([pid]);
    await mao.processos.sinalAoGrupo({ pid, inicio: "outro+1" }, "KILL");
    expect((await mao.processos.tabela()).some((p) => p.pid === pid)).toBe(true);
    await mao.processos.sinalAoGrupo({ pid, inicio: orfao.inicio }, "KILL");
    await ate("o órfão sair", async () => !(await mao.processos.tabela()).some((p) => p.pid === pid));
  });

  it("CP-GIT de verdade: worktree, a guarda com commit, mesclar e a branch que sai", async () => {
    const repo = join(casa, "Brain/repos/atelie-site");
    expect(await mao.arquivos.repos()).toEqual([repo]);
    await b.abrir({ programa: "shell", pasta: repo });
    expect((await perguntaDeWorktree(b, repo))?.repo).toBe(repo);
    const s = await noWorktree({ programa: "shell", repo });
    const w = s.worktree!;
    expect(readFileSync(join(repo, ".git/info/exclude"), "utf8")).toContain(".worktrees/\n");
    writeFileSync(join(w.caminho, "peça.txt"), "a\n");
    await b.encerrar([s.id]);
    expect(s.pendencia).toEqual({ tipo: "sem-commit", soltos: 1 });
    git(w.caminho, "add", ".");
    git(w.caminho, "-c", "user.name=Lia", "-c", "user.email=lia@exemplo.invalid", "commit", "-q", "-m", "A peça");
    await b.encerrar([s.id]);
    expect(s.pendencia).toMatchObject({ tipo: "fora-da-main", commits: 1, soltos: 0 });
    await b.encerrarDeixando(s.id);
    expect((await listarForaDaMain(b)).map((x) => [x.nome, x.assunto])).toEqual([[w.branch, "A peça"]]);
    expect(await mesclar(b, repo, w.branch)).toBe(true);
    expect(existsSync(join(repo, "peça.txt"))).toBe(true);
    // De uma subpasta e de um worktree da pessoa: a raiz e o exclude quem diz é o git.
    mkdirSync(join(repo, "sub"));
    git(repo, "worktree", "add", "-q", "-b", "da-pessoa", join(casa, "arvore"));
    for (const [pasta, raiz] of [[join(repo, "sub"), repo], [join(casa, "arvore"), join(casa, "arvore")]]) {
      const w2 = (await noWorktree({ programa: "shell", repo: pasta })).worktree!;
      expect(w2.repo).toBe(raiz);
      expect(git(raiz, "status", "--porcelain")).not.toContain(".worktrees");
    }
    expect(existsSync(join(repo, "sub/.git"))).toBe(false);
    // Outra, sem nada: some inteira ao fechar.
    const vazia = await noWorktree( { programa: "shell", repo });
    await b.encerrar([vazia.id]);
    expect(existsSync(vazia.worktree!.caminho)).toBe(false);
    expect(git(repo, "branch", "--list", vazia.worktree!.branch)).toBe("");
  });

  it("a mesma branch em dois repositórios de verdade: a aberta num não esconde os commits da outra", async () => {
    const [site, loja] = ["atelie-site", "atelie-loja"].map((n) => join(casa, "Brain/repos", n));
    mkdirSync(loja);
    git(loja, "init", "-q", "-b", "main");
    git(loja, "commit", "-q", "--allow-empty", "-m", "Primeiro");
    const [a, c] = [await noWorktree({ programa: "shell", repo: site }), await noWorktree({ programa: "shell", repo: loja })];
    expect(a.worktree!.branch).toBe(c.worktree!.branch);
    for (const s of [a, c]) git(s.pasta, "commit", "-q", "--allow-empty", "-m", "A peça");
    // Um shell dentro do worktree aberto é do mesmo repositório: a branch segue de fora da lista.
    await b.abrir({ programa: "shell", pasta: c.pasta });
    await b.encerrarDeixando(a.id);
    expect((await listarForaDaMain(b)).map((x) => [x.repo, x.nome])).toEqual([[site, a.worktree!.branch]]);
  });

  it("as CLIs da pessoa pelo PATH do shell de login, com modelo, conta e a passagem ao fechar", async () => {
    cli("claude", 'if [ "$1" = --help ]; then echo "--model --effort"; exit; fi\nif [ "$1" = --version ]; then echo 9.9.9; exit; fi\necho "ARGS=$* CONTA=$CLAUDE_CONFIG_DIR"; read x');
    cli("codex", "sleep 60");
    expect(await mao.cli.versao("claude")).toEqual({ codigo: 0, saida: "9.9.9\n" });
    expect(await mao.cli.versao("agy")).toMatchObject({ codigo: 127 });
    const t0 = Date.now();
    expect(await mao.cli.ajuda("codex")).toEqual({ esgotou: true });
    expect(Date.now() - t0).toBeLessThan(6500);
    const s = await b.abrir({
      programa: "claude",
      pasta: join(casa, "Brain"),
      conta: { nome: "Ateliê", pasta: join(casa, ".claude-atelie") },
      escolha: { modelo: "opus", esforco: "alto" },
      opcoes: ["Siga o passo d'água"],
    });
    await ate("a CLI", () => telaDe(s.terminal!.id).includes("CONTA="));
    expect(telaDe(s.terminal!.id).replace(/\n/g, "")).toContain(`ARGS=--model opus --effort high Siga o passo d'água CONTA=${casa}/.claude-atelie`);
    const arquivos = mao.arquivos.arquivos();
    const lista = await listarParaContinuar(arquivos, [mao.arquivos.brain(), "~/Brain"], mao.arquivos.home());
    expect(lista.aContinuar.map((p) => p.nome)).toEqual(["2026-10-28 Ateliê - peça A"]);
    await arquivos.trocarDentro(join(casa, "Brain"), join(casa, "Brain/continuar/a-continuar/2026-10-29 Ateliê - peça B/prompt.txt"), null, "Siga.\n");
    await b.fechar(s.id);
    expect(s.pendencia).toEqual({ tipo: "encerrar", passagem: ["2026-10-29 Ateliê - peça B"] });
  });

  it("a conta nova usa o que é da pessoa por atalho, e o login de cada uma não sai do lugar", async () => {
    const principal = join(casa, ".claude");
    mkdirSync(join(principal, "projects"), { recursive: true });
    for (const [nome, texto] of [["settings.json", "{}"], ["CLAUDE.md", "regras"], [".credentials.json", "segredo-de-exemplo"]]) writeFileSync(join(principal, nome), texto);
    const nova = contaNova("Ateliê", [], mao.arquivos.home());
    if ("recusa" in nova) throw new Error(nova.recusa);
    expect((await prepararConta(mao, nova.conta)).map((i) => [i.nome, i.estado])).toEqual([["projects", "criado"], ["settings.json", "criado"], ["CLAUDE.md", "criado"]]);
    expect(readdirSync(nova.conta.pasta).sort()).toEqual(["CLAUDE.md", "projects", "settings.json"]);
    expect(readlinkSync(join(nova.conta.pasta, "projects"))).toBe(join(principal, "projects"));
    expect(statSync(nova.conta.pasta).mode & 0o777).toBe(0o700);
    // A CLI entra na conta: o login nasce na pasta dela, e o da principal fica igual.
    cli("claude", 'echo novo > "$CLAUDE_CONFIG_DIR/.credentials.json"; echo ENTROU; read x');
    const s = await b.abrir({ programa: "claude", pasta: join(casa, "Brain"), conta: nova.conta });
    await ate("a CLI", () => telaDe(s.terminal!.id).includes("ENTROU"));
    expect(lstatSync(join(nova.conta.pasta, ".credentials.json")).isSymbolicLink()).toBe(false);
    expect(readFileSync(join(principal, ".credentials.json"), "utf8")).toBe("segredo-de-exemplo");
    await expect(mao.prepararConta(".claude")).rejects.toThrow("não vale");
    await expect(mao.prepararConta("../fora")).rejects.toThrow("não vale");
  });

  it("o tema das ferramentas: com o arquivo onde a CLI lê a opção vai, sem ele a linha é a de sempre, e desligar tira", async () => {
    const mentira = 'if [ "$1" = --help ]; then echo "--model --settings -c, --config"; exit; fi\nprintf "<%s>" "$@"; echo " PRONTO"; read x';
    for (const c of ["claude", "codex"]) cli(c, mentira);
    for (const c of [".claude", ".codex", "outra"]) mkdirSync(join(casa, c));
    b.comTema = true;
    const abrir = async (programa: "claude" | "codex", opcoes: string[], escuro = false) => {
      const s = await b.abrir({ programa, pasta: join(casa, "Brain"), opcoes, escuro });
      await ate("a CLI", () => telaDe(s.terminal!.id).includes("PRONTO"));
      // O processo da sessão é a ferramenta: a conferência se troca por ela.
      expect((await mao.processos.tabela()).find((p) => p.pid === s.terminal!.pid)!.argv.join(" ")).toContain(join(casa, ".local/bin", programa));
      return telaDe(s.terminal!.id).replace(/\n/g, "");
    };
    expect(await abrir("claude", ["Siga d'água $HOME"])).toContain('<--settings><{"theme":"custom:novasce-claro"}><Siga d\'água $HOME> PRONTO');
    expect(await abrir("codex", ["resume", "--last"], true)).toContain('<-c><tui.theme="novasce-escuro"><resume><--last> PRONTO');
    // O perfil da pessoa aponta para outra pasta, que não tem o tema.
    const perfil = readFileSync(join(casa, ".profile"), "utf8");
    writeFileSync(join(casa, ".profile"), `${perfil}export CLAUDE_CONFIG_DIR="$HOME/outra"\nexport CODEX_HOME="$HOME/outra"\n`);
    expect(await abrir("claude", ["Siga"])).toContain("<Siga> PRONTO");
    expect(await abrir("claude", ["Siga"])).not.toContain("settings");
    expect(await abrir("codex", ["Siga"])).not.toContain("tui.theme");
    writeFileSync(join(casa, ".profile"), `${perfil}export CLAUDE_CODE_SAFE_MODE=1\n`);
    expect(await abrir("claude", ["Siga"])).not.toContain("settings");
    expect(readdirSync(join(casa, "outra"))).toEqual([]);
    const pastas = pastasDoTema(casa, []);
    writeFileSync(join(casa, ".claude/themes/novasce-claro.json"), "o meu");
    expect(await tirarTema(mao.arquivos.arquivos(), pastas)).toEqual([]);
    expect(readdirSync(join(casa, ".claude/themes"))).toEqual(["novasce-claro.json"]);
    expect(readdirSync(join(casa, ".codex/themes"))).toEqual([]);
    // Uma pasta de temas que é atalho para fora da pasta da ferramenta não se toca.
    rmSync(join(casa, ".codex/themes"), { recursive: true });
    symlinkSync(join(casa, "outra"), join(casa, ".codex/themes"));
    expect(await gravarTema(mao.arquivos.arquivos(), pastas[1])).toBe("falhou");
    expect(readdirSync(join(casa, "outra"))).toEqual([]);
  });

  it("Ver os commits com uma branch de nome hostil mostra os commits e não roda o nome", async () => {
    const repo = join(casa, "Brain/repos/atelie-site");
    const nome = "sessao-1';touch${IFS}INVADIU;'";
    git(repo, "switch", "-q", "-c", nome);
    git(repo, "-c", "user.name=Lia", "-c", "user.email=lia@exemplo.invalid", "commit", "-q", "--allow-empty", "-m", "A peça hostil");
    git(repo, "switch", "-q", "main");
    await b.abrir({ programa: "shell", pasta: repo });
    const [achada] = await listarForaDaMain(b);
    expect(achada.nome).toBe(nome);
    const s = (await verCommits(b, achada))!;
    await ate("os commits", () => telaDe(s.terminal!.id).includes("A peça hostil"));
    await mao.terminal.escrever(s.terminal!.id, "echo F-$((1+1))\n");
    await ate("o shell depois", () => telaDe(s.terminal!.id).includes("F-2"));
    expect(existsSync(join(repo, "INVADIU"))).toBe(false);
  });

  it("CP-GIT-07 de verdade: leitura no GitHub e envio para outro lugar não manda nada", async () => {
    const repo = join(casa, "Brain/repos/atelie-site");
    const fora = join(casa, "fora.git");
    git(casa, "init", "-q", "--bare", fora);
    git(repo, "branch", "sessao-1-2026-10-28");
    git(repo, "remote", "add", "origin", "https://github.com/exemplo/atelie-site.git");
    // Os três jeitos de o git enviar para outro lugar.
    for (const [por, tirar] of [
      [["remote", "set-url", "--push", "origin", fora], ["config", "--unset-all", "remote.origin.pushurl"]],
      [["config", `url.${fora}.pushInsteadOf`, "https://github.com/exemplo/atelie-site.git"], ["config", "--unset-all", `url.${fora}.pushInsteadOf`]],
      [["config", `url.${fora}.insteadOf`, "https://github.com/exemplo/atelie-site.git"], ["config", "--unset-all", `url.${fora}.insteadOf`]],
    ]) {
      git(repo, ...por);
      expect(await abrirPR(b, repo, "sessao-1-2026-10-28")).toBe(false);
      expect(git(fora, "branch", "--list")).toBe("");
      git(repo, ...tirar);
    }
  });

  it("CP-CON-10 de verdade: prompt.txt que é atalho para fora do brain não vai para a IA nem para a área de transferência", async () => {
    const brain = join(casa, "Brain");
    const pasta = join(brain, "continuar/a-continuar/2026-10-30 Ateliê - atalho");
    mkdirSync(pasta);
    writeFileSync(join(casa, "reservado.txt"), "conteudo-reservado-de-exemplo\n");
    symlinkSync(join(casa, "reservado.txt"), join(pasta, "prompt.txt"));
    const arquivos = mao.arquivos.arquivos();
    let enviado = "";
    const r = await abrirPasta(arquivos, { brain, pasta, app: "Tenancy", cliExiste: async () => true, iniciar: async (t) => ((enviado = t), true) });
    expect(enviado).toBe("");
    expect(r).toEqual({ abriu: false, motivo: "prompt-fora", pasta });
    await expect(copiarPrompt(arquivos, brain, pasta)).rejects.toThrow("fora das notas");
  });

  it("CP-CON-10 com a troca no meio: o atalho que vai e vem enquanto se lê não deixa sair nada de fora", async () => {
    const brain = join(casa, "Brain");
    const pasta = join(brain, "continuar/a-continuar/2026-10-28 Ateliê - peça A");
    writeFileSync(join(casa, "reservado.txt"), "conteudo-reservado-de-exemplo\n");
    const troca = spawn("bash", ["-c", 'while :; do ln -s "$1" a.tmp; mv -T a.tmp prompt.txt; echo Siga. > b.tmp; mv -T b.tmp prompt.txt; done', "x", join(casa, "reservado.txt")], { cwd: pasta, stdio: "ignore" });
    try {
      const vistos = new Map<string, number>();
      for (const fim = Date.now() + 8_000; Date.now() < fim && !(vistos.get("fora")! > 200 && vistos.get("Siga.\n")! > 200 && vistos.get("total")! > 5_000); ) {
        const v = await copiarPrompt(mao.arquivos.arquivos(), brain, pasta).catch(() => "fora");
        for (const k of [v, "total"]) vistos.set(k, (vistos.get(k) ?? 0) + 1);
      }
      expect(vistos.get("conteudo-reservado-de-exemplo\n") ?? 0).toBe(0);
      expect(vistos.get("fora")).toBeGreaterThan(20);
      expect(vistos.get("Siga.\n")).toBeGreaterThan(20);
    } finally {
      troca.kill("SIGKILL");
      await new Promise((r) => troca.once("exit", r));
    }
  });

  it("continuados que é atalho para fora: a pasta não sai das notas, nem ao abrir nem ao devolver", async () => {
    const brain = join(casa, "Brain");
    const pasta = join(brain, "continuar/a-continuar/2026-10-28 Ateliê - peça A");
    mkdirSync(join(casa, "fora"));
    symlinkSync(join(casa, "fora"), join(brain, "continuar/continuados"));
    const r = await abrirPasta(mao.arquivos.arquivos(), { brain, pasta, app: "Tenancy", cliExiste: async () => true, iniciar: async () => true });
    expect(r).toEqual({ abriu: false, motivo: "nao-moveu", pasta });
    expect(readdirSync(join(casa, "fora"))).toEqual([]);
    expect(existsSync(join(pasta, "prompt.txt"))).toBe(true);
  });

  it("a fila e os envios no disco: centenas de pastas, NFC e NFD, CRLF e duas gravações ao mesmo tempo", async () => {
    const brain = join(casa, "Brain");
    const arquivos = mao.arquivos.arquivos();
    const aEnviar = join(brain, "envios/a-enviar");
    const daFila = join(brain, "continuar/a-continuar");
    for (let i = 0; i < 300; i++) {
      const nome = `2026-11-${String((i % 27) + 1).padStart(2, "0")} Ateliê ${i} - peça`.normalize(i % 2 ? "NFD" : "NFC");
      for (const raiz of [aEnviar, daFila]) {
        mkdirSync(join(raiz, nome), { recursive: true });
        writeFileSync(join(raiz, nome, "LEIA.txt"), "PRA QUEM\r\nLia\r\n\r\nPRECISA VOLTAR\r\nO sim da Lia.\r\n");
        writeFileSync(join(raiz, nome, raiz === aEnviar ? "mensagem.txt" : "prompt.txt"), "Oi!\r\n");
      }
    }
    const antes = performance.now();
    const [fila, envios] = [await listarParaContinuar(arquivos, [brain], casa), await listarEnvios(arquivos, [brain])];
    console.log(`fila de ${fila.aContinuar.length} e envios de ${envios["a-enviar"].length} lidos em ${Math.round(performance.now() - antes)} ms`);
    expect([fila.aContinuar.length, envios["a-enviar"].length]).toEqual([301, 300]);

    // O Enviei de um nome em NFD move aquela pasta, com o dia dentro, e volta igual.
    const e = envios["a-enviar"].find((x) => x.caminho !== x.caminho.normalize("NFC"))!;
    const r = await enviei(arquivos, e.caminho, "2026-11-27");
    if (r.pergunta) throw new Error("o LEIA dizia o que precisa voltar");
    expect([existsSync(e.caminho), readFileSync(join(r.pasta, "enviado-em.txt"), "utf8")]).toEqual([false, "2026-11-27\n"]);
    await desfazerEnviei(arquivos, e.caminho, r);
    expect(readdirSync(e.caminho).sort()).toEqual(["LEIA.txt", "mensagem.txt"]);

    // O destino já tem uma pasta com aquele nome: nada se sobrescreve.
    const outro = envios["a-enviar"][0];
    const ocupado = join(brain, "envios/aguardando-resposta", basename(outro.caminho));
    mkdirSync(ocupado, { recursive: true });
    writeFileSync(join(ocupado, "de-antes.txt"), "fica\n");
    const s = await enviei(arquivos, outro.caminho, "2026-11-27");
    if (s.pergunta) throw new Error("o LEIA dizia o que precisa voltar");
    expect(s.pasta).not.toBe(ocupado);
    expect(readdirSync(ocupado)).toEqual(["de-antes.txt"]);
    expect(existsSync(join(await fecharEnvio(arquivos, s.pasta), "LEIA.txt"))).toBe(true);

    // Dois Fiz e outra sessão gravando no mesmo ORDEM.txt: cada linha sai uma vez e nada se perde.
    const ordem = join(daFila, "ORDEM.txt");
    const linhas = Array.from({ length: 12 }, (_, i) => `CONFERIR em 26/11: a peça ${i}`);
    writeFileSync(ordem, ["Legenda que o app não entende", ...linhas, "## Ateliê", ""].join("\r\n"));
    const feitas = await Promise.all([...linhas, ...linhas].map((l) => conferenciaFeita(arquivos, brain, l)));
    expect(feitas.filter(Boolean)).toHaveLength(12);
    expect(readFileSync(ordem, "utf8")).toBe("Legenda que o app não entende\r\n## Ateliê\r\n");

    // Duas folhas da resposta abertas ao mesmo tempo: uma grava, a outra fica sabendo.
    const pasta = fila.aContinuar[0].caminho;
    const duas = await Promise.all(["Azul.", "Verde."].map((t) => gravarResposta(arquivos, brain, pasta, null, t, "2026-11-27T10:00")));
    expect(duas.filter(Boolean)).toHaveLength(1);
    const gravada = duas.find(Boolean)!;
    expect(readFileSync(join(pasta, "resposta.txt"), "utf8")).toBe(gravada.depois);
    expect(await desfazerResposta(arquivos, brain, pasta, gravada)).toBe(true);
    expect(existsSync(join(pasta, "resposta.txt"))).toBe(false);
  }, 60_000);

  it("CP-CON-06 de verdade: 256 KB entram pelo terminal, inteiros, e a linha de comando não os mostra", async () => {
    symlinkSync(resolve("../../scripts/linux/cli-de-mentira.mjs"), join(casa, ".local/bin/claude"));
    const brain = join(casa, "Brain");
    const pasta = join(brain, "continuar/a-continuar/2026-10-28 Ateliê - peça A");
    const prompt = "conteudo-reservado-de-exemplo: ação, \"aspas\" & $HOME\n".repeat(6_000).slice(0, 250_000) + "\nFIM\n";
    writeFileSync(join(pasta, "prompt.txt"), prompt);
    const r = await abrirPasta(mao.arquivos.arquivos(), {
      brain,
      pasta,
      app: "Tenancy",
      cliExiste: async () => true,
      iniciar: async (texto) => {
        const s = await b.abrir({ programa: "claude", pasta: brain });
        const e = await telas.entregar(s.id, texto);
        return e === "entregue";
      },
    });
    expect(r.abriu).toBe(true);
    await ate("o pedido", () => existsSync(join(casa, "pedido.txt")));
    const chegou = readFileSync(join(casa, "pedido.txt"), "utf8");
    expect(chegou.length).toBeGreaterThan(250_000);
    expect(chegou.endsWith(prompt)).toBe(true);
    const daSessao = (await mao.processos.tabela()).filter((p) => p.ambiente?.[MARCA]);
    expect(daSessao.length).toBeGreaterThan(0);
    expect(JSON.stringify(daSessao)).not.toContain("conteudo-reservado");
  });

  it("o relatório lê os registros das CLIs sem levar conversa nem chave, e não grava nada", async () => {
    const dia = new Date(2026, 9, 20, 9).getTime();
    const hora = (min: number) => new Date(dia + min * 60_000).toISOString();
    const gravar = (p: string, linhas: object[]) => {
      mkdirSync(resolve(casa, p, ".."), { recursive: true });
      writeFileSync(join(casa, p), linhas.map((l) => JSON.stringify(l) + "\n").join(""));
    };
    const resposta = (min: number, id: string, model: string, saida: number) => ({ type: "assistant", timestamp: hora(min), requestId: id, message: { id, model, content: [{ type: "text", text: "TEXTO-DA-CONVERSA" }], usage: { input_tokens: 0, output_tokens: saida } } });
    const repo = join(casa, "Brain/repos/oficina");
    gravar(".claude/projects/-b/s1.jsonl", [{ type: "user", timestamp: hora(0), cwd: repo, message: { role: "user", content: "a chave é CHAVE-DE-MENTIRA" } }, resposta(15, "a", "claude-opus-5", 1_000_000), resposta(30, "b", "modelo-de-exemplo", 5)]);
    gravar(".codex/sessions/2026/10/20/rollout-1.jsonl", [
      { timestamp: hora(10), type: "session_meta", payload: { cwd: join(casa, "Brain"), instructions: "TEXTO-DA-CONVERSA" } },
      { timestamp: hora(20), type: "event_msg", payload: { type: "token_count", rate_limits: { primary: { used_percent: 30, window_minutes: 300, resets_at: 1 }, secondary: null } } },
    ]);
    gravar(".gemini/antigravity-cli/history.jsonl", [{ display: "TEXTO-DA-CONVERSA", timestamp: dia, workspace: "/x/cadernos", conversationId: "c1" }]);
    gravar(".claude.json", [{ oauthAccount: { accountUuid: "ID-DA-CONTA", emailAddress: "lia@exemplo.invalid" }, cachedUsageUtilization: { fetchedAtMs: dia, accountUuid: "ID-DA-CONTA", utilization: { seven_day: { utilization: 82, resets_at: null } } } }]);
    gravar(".claude-contas/atelie/projects/-c/s2.jsonl", [{ type: "user", timestamp: hora(0), cwd: "/x/atelie" }]);
    symlinkSync("/etc/hostname", join(casa, ".claude/projects/-b/fora.jsonl"));

    const retrato = () => execFileSync("find", [casa, "-type", "f", "-printf", "%P %s %T@\n"], { encoding: "utf8" }).split("\n").sort();
    const antes = retrato();
    const r = new LeituraDoRelatorio(mao.registros, () => dia);
    const p = periodoDe(dia, "semana");
    await r.ler([join(casa, ".claude-contas/atelie")], p.inicio);
    await ate("o uso das contas", () => r.ver().uso);
    const e = r.ver();
    expect([e.fase, e.falhas]).toEqual(["pronto", []]);
    const c = contar(e.sessoes, p, p.fim);
    expect(c.pastas.map((x) => [x.nome, x.ms / 60_000, fraseDoCusto(x.custo)])).toEqual([["oficina", 30, "a partir de US$ 25"], ["Brain", 10, null], ["cadernos", 5, null], ["atelie", 0, null]]);
    expect(limitesDaConta(e.uso!.claude[0])?.semana?.usado).toBe(82);
    expect(e.uso!.codex?.cincoHoras?.usado).toBe(30);
    for (const x of ["TEXTO-DA-CONVERSA", "CHAVE-DE-MENTIRA", "ID-DA-CONTA", "lia@exemplo.invalid"]) expect(JSON.stringify(e)).not.toContain(x);
    expect(retrato()).toEqual(antes);
  });

  it("as notas no disco: milhares, NFC e NFD, CRLF, o que mudou por fora, o que não se deixa gravar e o que sai da pasta", async () => {
    const brain = join(casa, "Brain");
    const por = (c: string, t: string | Buffer) => {
      mkdirSync(join(brain, c, ".."), { recursive: true });
      writeFileSync(join(brain, c), t);
    };
    const nfd = "Reunia\u0303o";
    for (let i = 0; i < 3_000; i++) por(`Acervo/P${i % 40}/Nota ${i}.md`, `# Nota ${i}\n\n${"luz e madeira ".repeat(40)}\n${i % 30 ? "" : "[[Reunião]]"}\n`);
    por(`Atas/${nfd}.md`, `\uFEFF# ${nfd}\r\npauta\r\n`);
    por("velha.md", Buffer.from([0x63, 0xe9, 0x0a]));
    writeFileSync(join(casa, "segredo.md"), "reservado");
    symlinkSync(join(casa, "segredo.md"), join(brain, "atalho.md"));
    const notas = mao.arquivos.notas();
    const lista = await notas.listar(brain, []);
    expect(lista.notas.filter((n) => n.caminho.startsWith("Acervo/")).length).toBe(3_000);
    const busca = await notas.buscar(brain, [], "REUNIAO", 200);
    expect(busca.achadas.length).toBe(101);
    expect((await notas.buscar(brain, [], "reservado", 9)).achadas).toEqual([]);

    const c = new Caderno({ arquivos: mao.arquivos.arquivos(), mao: notas, sistema: "linux" });
    const folha = (): Folha => {
      const e = c.ver();
      if (e.fase !== "aberta") throw new Error(JSON.stringify(e));
      return e.folha;
    };
    let t = "";
    const abrir = async (nome: string) => {
      await c.abrir(brain, nome);
      t = folha().texto;
      c.ligar({ texto: () => t, trocar: (x) => void (t = x) });
    };
    const digitar = async (x: string) => {
      c.escreveu((t += x));
      await c.gravar();
    };
    await abrir(`Atas/${nfd}.md`);
    await digitar("fim");
    const ata = join(brain, "Atas", `${nfd}.md`);
    expect(readFileSync(ata, "utf8")).toBe(`\uFEFF# ${nfd}\r\npauta\r\nfim`);
    const m = await c.mudar({ nome: "Ata de quinta" }, { raiz: brain, pular: [] }, []);
    expect([m.acertadas, m.ficaram]).toEqual([100, []]);
    expect(readdirSync(join(brain, "Atas"))).toEqual(["Ata de quinta.md"]);
    expect(readFileSync(join(brain, "Acervo/P0/Nota 0.md"), "utf8")).toContain("[[Ata de quinta]]");
    expect(await c.desfazerMudanca(m.mudanca)).toEqual([]);
    expect(readFileSync(ata, "utf8")).toBe(`\uFEFF# ${nfd}\r\npauta\r\nfim`);
    expect(readdirSync(join(brain, "Atas"))).toEqual([`${nfd}.md`]);

    writeFileSync(ata, "de fora");
    await digitar(" meu");
    expect([folha().situacao, readFileSync(ata, "utf8")]).toEqual(["conflito", "de fora"]);
    await c.ficarComAMinha();
    expect(readFileSync(ata, "utf8")).toBe(`# ${nfd}\npauta\nfim meu`);

    chmodSync(ata, 0o444);
    await digitar("!");
    expect(folha()).toMatchObject({ situacao: "erro", motivo: "o sistema não deixa mexer neste arquivo" });
    chmodSync(ata, 0o644);
    await c.conferir();
    expect(readFileSync(ata, "utf8").endsWith("meu!")).toBe(true);

    await abrir("velha.md");
    await digitar("x");
    expect([folha().situacao, [...readFileSync(join(brain, "velha.md"))]]).toEqual(["so-leitura", [0x63, 0xe9, 0x0a]]);
    await c.abrir(brain, "atalho.md");
    expect(c.ver()).toMatchObject({ fase: "falhou", motivo: "é um atalho para fora das notas" });
    expect(execFileSync("find", [brain, "-name", ".tenancy-*"], { encoding: "utf8" })).toBe("");
  });

  it("a CLI que sai com 127 antes de receber devolve a pasta", async () => {
    cli("claude", "exit 127");
    const brain = join(casa, "Brain");
    const pasta = join(brain, "continuar/a-continuar/2026-10-28 Ateliê - peça A");
    const r = await abrirPasta(mao.arquivos.arquivos(), {
      brain,
      pasta,
      app: "Tenancy",
      cliExiste: async () => true,
      iniciar: async (texto) => (await telas.entregar((await b.abrir({ programa: "claude", pasta: brain })).id, texto)) === "entregue",
    });
    expect(r).toEqual({ abriu: false, motivo: "sessao-falhou", pasta });
    expect(existsSync(join(pasta, "prompt.txt"))).toBe(true);
  });

  it("revogações ao mesmo tempo pelo ajudante: nenhuma traz outra de volta", async () => {
    const pasta = join(casa, "Brain");
    const allow = Array.from({ length: 12 }, (_, i) => `Bash(exemplo ${i}:*)`);
    mkdirSync(join(pasta, ".claude"));
    const arquivo = join(pasta, ".claude/settings.local.json");
    writeFileSync(arquivo, JSON.stringify({ permissions: { allow: [...allow, "fica"] } }));
    expect(await Promise.all(allow.map((regra) => revogar(b, { regra, pasta })))).toEqual(allow.map(() => true));
    expect(JSON.parse(readFileSync(arquivo, "utf8"))).toEqual({ permissions: { allow: ["fica"] } });
  });

  it("encerrar tudo com só um shell aberto leva o filho que ignora HUP e TERM", async () => {
    const s = await b.abrir({ programa: "shell", pasta: casa });
    await mao.terminal.escrever(s.terminal!.id, "bash -c 'trap \"\" HUP TERM; echo TEI\"\"MOSO; while :; do sleep 1; done' &\n");
    await ate("o filho", () => telaDe(s.terminal!.id).includes("TEIMOSO"));
    await b.encerrarTudo();
    expect((await mao.processos.tabela()).filter((p) => p.ambiente?.[MARCA] === s.id)).toEqual([]);
  });

  it("pasta que sumiu e programa que não existe viram recado, sem sessão na lista", async () => {
    await expect(b.abrir({ programa: "shell", pasta: join(casa, "sumiu") })).rejects.toThrow("a pasta não existe");
    expect(b.sessoes()).toEqual([]);
    expect(b.recadoAtual).toMatchObject({ erro: true });
  });
});
