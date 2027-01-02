// Onde mora o processo de uma sessão, e o que acontece com ele em cada caso, medido no app de verdade, no
// Linux: fechar a janela pelo X, com a IA aberta e só com terminal; suspender; desligar; e o app morto à força.
// A conta da página Máquinas sai daqui. CLI de mentira, casa temporária, sem conta e sem rede.
//
// Suspender e desligar são o que dá para fazer sem mexer no computador: todos os processos parados e soltos
// (SIGSTOP e SIGCONT), e o SIGTERM que o sistema manda a cada um quando desliga.
// Precisa do mesmo que o `p3-app.mjs`, mais o python3 e a libX11, dentro de um `dbus-run-session`.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/onde-roda-app.mjs <pasta das fotos>
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const binario = join(raiz, "target/debug/novasce-tenancy");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "onde-roda-fotos"));
const PORTA = Number(process.env.PORTA ?? 4481);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
const ATELIE = join(casa, "Espaços/Ateliê");
mkdirSync(fotos, { recursive: true });
for (const p of [join(casa, "Brain"), ATELIE, join(casa, "Espaços/Loja"), join(casa, ".local/bin")]) mkdirSync(p, { recursive: true });
writeFileSync(join(casa, ".profile"), `PATH="$HOME/.local/bin:$PATH"\n`);
// A CLI de mentira de sempre, com um relógio: a cada meio segundo ela escreve a hora num arquivo com o
// pid dela. É assim que se sabe se ela anda, está parada ou morreu. Com `teimosa` na casa, não sai por bem.
writeFileSync(
  join(casa, ".local/bin/claude"),
  `#!/usr/bin/env node
const fs = require("node:fs");
const casa = process.env.HOME;
if (!process.argv[2]?.startsWith("--")) {
  setInterval(() => fs.appendFileSync(casa + "/batidas/" + process.pid, Date.now() + "\\n"), 500);
  if (fs.existsSync(casa + "/teimosa")) {
    for (const s of ["SIGHUP", "SIGTERM", "SIGINT"]) process.on(s, () => {});
    process.stdin.on("error", () => {});
    process.stdout.on("error", () => {});
  }
}
import(${JSON.stringify(join(raiz, "scripts/linux/cli-de-mentira.mjs"))});
`,
  { mode: 0o755 },
);
mkdirSync(join(casa, "batidas"));

const env = { ...process.env, HOME: casa, XDG_DATA_HOME: join(casa, ".local/share"), SHELL: "/bin/bash", WEBKIT_DISABLE_DMABUF_RENDERER: "1", LIBGL_ALWAYS_SOFTWARE: "1", NO_AT_BRIDGE: "1", TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" };
for (const k of Object.keys(env)) if (/^(ANTHROPIC|CLAUDE|OPENAI|CODEX|TENANCY)/.test(k)) delete env[k];

const resultados = [];
const passa = (nome, ok, extra = "") => {
  resultados.push(!!ok);
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}${extra ? `: ${extra}` : ""}`);
};
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function http(metodo, caminho, corpo) {
  const r = await fetch(`http://127.0.0.1:${PORTA}${caminho}`, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo), headers: { "content-type": "application/json" } });
  const j = await r.json();
  if (j.value?.error) throw new Error(`${j.value.error}: ${j.value.message}`);
  return j.value;
}
let s = "";
let driver = null;
const js = (script, ...args) => http("POST", `/session/${s}/execute/sync`, { script, args });
const ate = async (nome, f, ms = 15_000) => {
  for (const fim = Date.now() + ms; ; await espera(100)) {
    const v = await f();
    if (v) return v;
    if (Date.now() > fim) throw new Error(`não aconteceu: ${nome}`);
  }
};
const ha = (seletor) => js(`return !!document.querySelector(arguments[0]);`, seletor);
const textos = () => js(`return document.body.innerText;`);
const clicar = (rotulo) =>
  ate(`o botão ${rotulo}`, () => js(`const b = [...document.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim() === arguments[0] && !x.disabled); if (b) b.click(); return !!b;`, rotulo));
const foto = async (nome) => writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64"));

async function abrirApp() {
  driver = spawn("WebKitWebDriver", [`--port=${PORTA}`], { env, stdio: "ignore" });
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: binario, args: [] } } } })).sessionId;
  await ate("a janela", () => ha(".janela"));
}
/** Os processos desta casa, com a linha de comando de cada um. */
const daCasa = () =>
  readdirSync("/proc").filter((p) => /^\d+$/.test(p)).flatMap((p) => {
    try {
      if (!readFileSync(`/proc/${p}/environ`, "utf8").includes(`HOME=${casa}\0`)) return [];
      return [{ pid: Number(p), exe: readlinkSync(`/proc/${p}/exe`), args: readFileSync(`/proc/${p}/cmdline`, "utf8").split("\0").filter(Boolean), pasta: readlinkSync(`/proc/${p}/cwd`) }];
    } catch {
      return [];
    }
  });
async function fecharODriver() {
  driver?.kill();
  driver = null;
  await ate("a porta livre", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => false, () => true));
}
/** O pai e a sessão (setsid) de um processo, do /proc. */
const parentes = (pid) => {
  const campos = readFileSync(`/proc/${pid}/stat`, "utf8").replace(/^.*\) /s, "").split(" ");
  return { estado: campos[0], pai: Number(campos[1]), sessao: Number(campos[3]) };
};
const doApp = () => daCasa().filter((x) => x.exe === binario);
const daIA = () => daCasa().filter((p) => p.args.some((a) => a.endsWith("/claude")) && !p.args.some((a) => a.startsWith("--")));
const batidas = (pid) => {
  const dela = join(casa, "batidas", String(pid));
  return existsSync(dela) ? readFileSync(dela, "utf8").trim().split("\n").length : 0;
};
const vivo = (pid) => daCasa().some((p) => p.pid === pid);
const terminais = () => daCasa().filter((p) => p.exe.endsWith("/bash") && p.pasta === join(casa, "Brain") && parentes(p.pid).sessao === p.pid);

/** O X da janela: o mesmo pedido que o sistema manda (WM_DELETE_WINDOW), sem passar pela tela. */
const fecharNoX = () =>
  execFileSync("python3", ["-I", "-c", `
import ctypes as c
x = c.CDLL("libX11.so.6")
x.XOpenDisplay.restype = c.c_void_p
x.XInternAtom.restype = c.c_ulong
x.XInternAtom.argtypes = [c.c_void_p, c.c_char_p, c.c_int]
x.XDefaultRootWindow.restype = c.c_ulong
x.XDefaultRootWindow.argtypes = [c.c_void_p]
d = x.XOpenDisplay(None)
P, D = x.XInternAtom(d, b"WM_PROTOCOLS", 0), x.XInternAtom(d, b"WM_DELETE_WINDOW", 0)
class M(c.Structure):
    _fields_ = [("type", c.c_int), ("serial", c.c_ulong), ("send", c.c_int), ("display", c.c_void_p), ("window", c.c_ulong), ("message", c.c_ulong), ("format", c.c_int), ("l", c.c_long * 5), ("pad", c.c_long * 12)]
def filhas(w):
    r, p, n, f = c.c_ulong(), c.c_ulong(), c.c_uint(), c.POINTER(c.c_ulong)()
    x.XQueryTree(c.c_void_p(d), c.c_ulong(w), c.byref(r), c.byref(p), c.byref(f), c.byref(n))
    return [f[i] for i in range(n.value)]
achou = 0
for w in filhas(x.XDefaultRootWindow(d)):
    nome = c.c_char_p()
    x.XFetchName(c.c_void_p(d), c.c_ulong(w), c.byref(nome))
    if not nome.value or b"Tenancy" not in nome.value: continue
    prot, n = c.POINTER(c.c_ulong)(), c.c_int()
    if not x.XGetWMProtocols(c.c_void_p(d), c.c_ulong(w), c.byref(prot), c.byref(n)): continue
    if D not in [prot[i] for i in range(n.value)]: continue
    m = M(type=33, window=w, message=P, format=32)
    m.l[0] = D
    x.XSendEvent(c.c_void_p(d), c.c_ulong(w), 0, c.c_long(0), c.byref(m))
    achou += 1
x.XFlush(c.c_void_p(d))
assert achou, "sem a janela do Tenancy"
`], { env, stdio: ["ignore", "ignore", "inherit"] });

async function nova(programa, pasta) {
  await clicar("Nova sessão");
  await clicar("outra pasta");
  await ate("o campo da pasta", () => js(`const c = document.querySelector('input[aria-label="pasta"]'); if (!c) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(c, arguments[0]); c.dispatchEvent(new Event("input", { bubbles: true })); return true;`, pasta));
  await clicar(programa);
  await clicar("Abrir");
}
async function comUmaIA() {
  await abrirApp();
  await nova("Claude", ATELIE);
  await ate("a CLI", () => daIA().length === 1);
  const { pid } = daIA()[0];
  await ate("as batidas dela", () => batidas(pid) > 2);
  return pid;
}
const saiu = async (pid, ms = 10_000) => ate("a CLI sair", () => !vivo(pid), ms).then(() => true, () => false);

try {
  await abrirApp();
  await js(`localStorage.setItem("tenancy.escolhas", JSON.stringify({ modoAvancado: true }));`);
  await espera(300);
  await js(`location.reload();`);
  await espera(800);
  await ate("a janela de novo", () => ha(".janela"));

  // Onde mora.
  await nova("Claude", ATELIE);
  await ate("a CLI", () => daIA().length === 1);
  const ia = daIA()[0].pid;
  await nova("shell", join(casa, "Brain"));
  await ate("o terminal", () => terminais().length === 1);
  const term = terminais()[0].pid;
  await ate("as batidas", () => batidas(ia) > 2);
  const [pIA, pTerm, app] = [parentes(ia), parentes(term), doApp()[0].pid];
  passa("a IA e o terminal são filhos do processo do app, cada um na sua sessão do sistema", pIA.pai === app && pTerm.pai === app && pIA.sessao === ia && pTerm.sessao === term && parentes(app).sessao !== ia);

  // Suspender: tudo para junto e volta junto.
  const deles = [app, ia, term];
  for (const p of deles) process.kill(p, "SIGSTOP");
  await espera(700);
  const paradas = batidas(ia);
  await espera(3000);
  passa("suspenso: a IA não anda, e não morre", batidas(ia) === paradas && parentes(ia).estado === "T");
  for (const p of deles) process.kill(p, "SIGCONT");
  await ate("a IA andar de novo", () => batidas(ia) > paradas + 2);
  passa("ao acordar: o mesmo processo segue, com o app, a IA e o terminal", deles.every(vivo) && (await textos()).length > 0);

  // Fechar a janela pelo X, com a IA aberta: pergunta, e enquanto isso nada para.
  fecharNoX();
  await ate("a pergunta", async () => (await textos()).includes("Sair encerra o Claude que está aberto"));
  await foto("1-a-pergunta");
  const antes = batidas(ia);
  await espera(1500);
  passa("fechar a janela com a IA aberta pergunta, e enquanto isso ela segue", batidas(ia) > antes && vivo(app));
  await clicar("Ficar");
  await espera(500);
  passa("Ficar não encerra nada", deles.every(vivo));
  fecharNoX();
  await clicar("Encerrar e sair");
  await ate("o app sair", () => doApp().length === 0);
  passa("Encerrar e sair: a IA e o terminal param com o app", (await saiu(ia)) && (await saiu(term)));
  await fecharODriver();

  // Só terminal: fecha sem perguntar.
  await abrirApp();
  await ate("o terminal de volta", () => terminais().length === 1);
  const sozinho = terminais()[0].pid;
  passa("o terminal reabre sozinho, e é outro processo; a IA espera o clique", sozinho !== term && daIA().length === 0);
  fecharNoX();
  const semPergunta = await ate("o app sair", () => doApp().length === 0).then(() => true, () => false);
  passa("só com terminal, fechar a janela sai sem perguntar, e o terminal para", semPergunta && (await saiu(sozinho)));
  await fecharODriver();

  // A que não sai por bem.
  writeFileSync(join(casa, "teimosa"), "");
  let pid = await comUmaIA();
  fecharNoX();
  const inicio = Date.now();
  await clicar("Encerrar e sair");
  await ate("o app sair", () => doApp().length === 0);
  passa("a que ignora o pedido de sair é encerrada à força na saída", await saiu(pid), `${((Date.now() - inicio) / 1000).toFixed(1)} s`);
  await fecharODriver();

  // Desligar com a que não sai por bem: o app vai, ela só sai com a força do sistema.
  pid = await comUmaIA();
  process.kill(doApp()[0].pid, "SIGTERM");
  await ate("o app sair", () => doApp().length === 0);
  await espera(4000);
  passa("desligar com a que ignora o pedido: ela fica até o sistema forçar", vivo(pid));
  await fecharODriver();
  await abrirApp();
  passa("se o sistema não a forçasse, a abertura seguinte mostraria a faixa", await ate("a faixa", async () => (await textos()).includes("rodando sem aba")).catch(() => false));
  process.kill(pid, "SIGKILL");
  passa("e ela para quando o sistema força", await saiu(pid));
  fecharNoX();
  await ate("o app sair", () => doApp().length === 0);
  await fecharODriver();
  rmSync(join(casa, "teimosa"));

  // Desligar: o SIGTERM do sistema chega ao app, e não há pergunta.
  pid = await comUmaIA();
  process.kill(doApp()[0].pid, "SIGTERM");
  await ate("o app sair", () => doApp().length === 0);
  passa("desligar: o app sai sem perguntar, e a IA para", await saiu(pid));
  await fecharODriver();

  // O app morto à força.
  pid = await comUmaIA();
  process.kill(doApp()[0].pid, "SIGKILL");
  passa("o app morto à força leva a IA junto", await saiu(pid));
  await fecharODriver();
} catch (e) {
  passa("a prova correu até o fim", false, e.message);
  await foto("falha").catch(() => {});
} finally {
  driver?.kill();
  for (const p of daCasa()) if (p.pid !== process.pid) try { process.kill(p.pid, "SIGKILL"); } catch { /* já saiu */ }
  await espera(300);
  rmSync(casa, { recursive: true, force: true });
}
console.log(`${resultados.filter(Boolean).length} de ${resultados.length}`);
process.exit(resultados.every(Boolean) ? 0 : 1);
