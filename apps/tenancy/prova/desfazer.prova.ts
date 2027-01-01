// O Desfazer do que a IA fez, sobre o ajudante de verdade e o git de verdade, numa casa
// temporária: cada caso confere o arquivo no disco, os vizinhos e a história do git.
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bancada } from "../src/bancada/bancada";
import { mexer, soOQueMudou } from "../src/feitos/desfazer";
import { lerRegistro, type FeitoAqui } from "../src/feitos/ler";
import { maoDoHost, type EventoDaMao, type Lugar } from "../src/mao/host";
import type { MaoDoHost } from "../src/mao/tipos";

const AJUDANTE = resolve(process.env.MAOS_HOST ?? "../../target/debug/maos-host");
let casa = "";
let repo = "";
let filho: ChildProcess;
let mao: MaoDoHost;
let b: Bancada;
const quedas: string[] = [];

const LIA = { GIT_AUTHOR_NAME: "Lia", GIT_AUTHOR_EMAIL: "lia@exemplo.invalid", GIT_COMMITTER_NAME: "Lia", GIT_COMMITTER_EMAIL: "lia@exemplo.invalid", GIT_CONFIG_NOSYSTEM: "1" };
const git = (...a: string[]) => execFileSync("git", a, { cwd: repo, encoding: "utf8", env: { ...process.env, HOME: casa, ...LIA } });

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


const por = (nome: string, texto: string | Buffer) => {
  mkdirSync(join(repo, nome, ".."), { recursive: true });
  writeFileSync(join(repo, nome), texto);
};
const ver = (nome: string) => (existsSync(join(repo, nome)) ? readFileSync(join(repo, nome), "utf8") : null);
/** Fecha com commit; a IA assina, a pessoa não. */
const fechar = (titulo: string, ia = true) => {
  git("add", "-A");
  git("commit", "-q", "-m", titulo, ...(ia ? ["-m", "Co-Authored-By: Claude <noreply@anthropic.com>"] : []));
};
const feito = async (titulo: string): Promise<FeitoAqui> => {
  const f = (await lerRegistro(b)).feitos.find((x) => x.titulo === titulo);
  if (!f) throw new Error(`o registro não mostra ${titulo}`);
  return f;
};

beforeEach(async () => {
  casa = realpathSync(mkdtempSync(join(tmpdir(), "casa da Lia ")));
  repo = join(casa, "Brain/repos/ateliê novo");
  mkdirSync(repo, { recursive: true });
  git("init", "-q", "-b", "main");
  por("Preços e prazos.md", "Caderno: 40\n");
  por("miolo.md", "40 folhas\n");
  fechar("Começo", false);
  mao = await subir();
  b = new Bancada(mao);
  quedas.length = 0;
});

afterEach(async () => {
  filho.stdin!.end();
  await new Promise((r) => (filho.exitCode !== null || filho.signalCode ? r(null) : filho.once("exit", r)));
  rmSync(casa, { recursive: true, force: true });
});

describe("o Desfazer só volta o que ainda está como a IA deixou, no git de verdade", () => {
  it("volta o dela, deixa o que a pessoa mexeu, e a história do git não muda", async () => {
    por("Preços e prazos.md", "Caderno: 45\n");
    por("miolo.md", "48 folhas\n");
    fechar("Troca os números");
    por("miolo.md", "48 folhas, conferidas\n");
    const antes = git("rev-parse", "HEAD");
    const f = await feito("Troca os números");
    expect([f.ia, f.volta]).toEqual(["claude", { acao: "desfazer", mexe: 1, mudou: 1, naoVolta: 0 }]);
    const v = await mexer(mao, f, "desfazer");
    expect([ver("Preços e prazos.md"), ver("miolo.md")]).toEqual(["Caderno: 40\n", "48 folhas, conferidas\n"]);
    expect(git("rev-parse", "HEAD")).toBe(antes);
    expect((await feito("Troca os números")).volta.acao).toBe("refazer");
    await mexer(mao, soOQueMudou(f, v, "desfazer"), "refazer");
    expect([ver("Preços e prazos.md"), ver("miolo.md")]).toEqual(["Caderno: 45\n", "48 folhas, conferidas\n"]);
  });

  it("criado, apagado e de nome trocado voltam; e a pessoa que gravou depois da leitura não perde nada", async () => {
    por("velho.md", "um texto comprido o bastante\npara o git ver o nome trocado\n");
    por("sai.md", "sai\n");
    fechar("Antes", false);
    rmSync(join(repo, "sai.md"));
    git("mv", "velho.md", "novo.md");
    por("criado.md", "criado\n");
    por("miolo.md", "da IA\n");
    fechar("Mexe em quatro");
    const f = await feito("Mexe em quatro");
    expect(f.volta).toEqual({ acao: "desfazer", mexe: 4, mudou: 0, naoVolta: 0 });
    por("miolo.md", "gravei agora\n");
    expect((await mexer(mao, f, "desfazer")).ficou).toEqual(["miolo.md"]);
    expect([ver("sai.md"), ver("novo.md"), ver("velho.md"), ver("criado.md"), ver("miolo.md")]).toEqual(["sai\n", null, "um texto comprido o bastante\npara o git ver o nome trocado\n", null, "gravei agora\n"]);
  });

  it("commit da pessoa por cima, imagem, permissão e atalho ficam como estão, e a tela sabe antes do clique", async () => {
    por("foto.png", Buffer.from([137, 80, 78, 71, 0, 1, 2, 255, 254]));
    por("roda.sh", "#!/bin/sh\n");
    fechar("Base", false);
    por("foto.png", Buffer.from([137, 80, 78, 71, 0, 9, 9, 255, 254]));
    chmodSync(join(repo, "roda.sh"), 0o755);
    symlinkSync("miolo.md", join(repo, "atalho.md"));
    por("miolo.md", "da IA\n");
    fechar("Mexe no que não é texto");
    por("miolo.md", "da pessoa\n");
    fechar("A pessoa por cima", false);
    const f = await feito("Mexe no que não é texto");
    expect(f.volta).toEqual({ acao: null, mexe: 0, mudou: 1, naoVolta: 3 });
    // Nem com o pedido vindo assim mesmo.
    expect((await mexer(mao, f, "desfazer")).mexeu).toEqual([]);
    expect([readFileSync(join(repo, "foto.png"))[5], statSync(join(repo, "roda.sh")).mode & 0o111, ver("miolo.md")]).toEqual([9, 0o111, "da pessoa\n"]);
  });

  it("imagem que só mudou de nome não se perde: a volta é recusada inteira", async () => {
    por("a.png", Buffer.from([137, 80, 78, 71, 0, 1, 2, 255, 254]));
    fechar("Põe a imagem", false);
    git("mv", "a.png", "b.png");
    fechar("Troca o nome da imagem");
    await mexer(mao, await feito("Troca o nome da imagem"), "desfazer");
    expect([existsSync(join(repo, "a.png")), readFileSync(join(repo, "b.png")).length]).toEqual([false, 9]);
  });

  it("quebra de linha do Windows, pelas regras do repositório, volta como estava no disco", async () => {
    por(".gitattributes", "*.txt text eol=crlf\n");
    por("lista.txt", "um\r\ndois\r\n");
    fechar("Regras", false);
    por("lista.txt", "um\r\ntrês\r\n");
    fechar("Troca a lista");
    const f = await feito("Troca a lista");
    expect(f.volta.acao).toBe("desfazer");
    await mexer(mao, f, "desfazer");
    expect(ver("lista.txt")).toBe("um\r\ndois\r\n");
  });

  it("branch de sessão sem pasta aparece sem Desfazer, e com a pasta aberta volta na pasta dela", async () => {
    git("switch", "-q", "-c", "sessao-1-2026-12-30");
    por("miolo.md", "na branch\n");
    fechar("Feito na branch");
    git("switch", "-q", "main");
    expect(await feito("Feito na branch")).toMatchObject({ pasta: null, volta: { acao: null } });
    expect(ver("miolo.md")).toBe("40 folhas\n");
  });
});
