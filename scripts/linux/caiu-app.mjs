// A prova da sessão que caiu no app de verdade, no Linux: o app morre à força (kill -9) com
// duas sessões abertas, uma num cérebro de trabalho e outra no Pessoal, e reabre. Só volta
// sozinha a do cérebro em que a pessoa escolheu isso, e só com a cara nova ligada. A que
// fechou junto com o app não caiu. CLI de mentira, casa temporária, sem conta e sem rede.
// Precisa do mesmo que o `p3-app.mjs`, dentro de um `dbus-run-session`.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/caiu-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const binario = join(raiz, "target/debug/novasce-tenancy");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "caiu-fotos"));
const PORTA = Number(process.env.PORTA ?? 4461);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
const ATELIE = join(casa, "Espaços/Ateliê");
mkdirSync(fotos, { recursive: true });
for (const p of [join(casa, "Brain"), ATELIE, join(casa, "Espaços/Loja"), join(casa, ".local/bin")]) mkdirSync(p, { recursive: true });
writeFileSync(join(casa, ".profile"), `PATH="$HOME/.local/bin:$PATH"\n`);
symlinkSync(join(raiz, "scripts/linux/cli-de-mentira.mjs"), join(casa, ".local/bin/claude"));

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
const escolher = (rotulo, valor) =>
  ate(rotulo, () => js(`const c = document.querySelector('select[aria-label="' + arguments[0] + '"]'); if (!c) return false; c.value = arguments[1]; c.dispatchEvent(new Event("change", { bubbles: true })); return true;`, rotulo, valor));
const valor = (rotulo) => js(`return document.querySelector('select[aria-label="' + arguments[0] + '"]')?.value ?? null;`, rotulo);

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
/** As CLIs abertas: a pasta e os argumentos de cada uma. */
const clis = () =>
  daCasa().filter((p) => p.args.some((a) => a.endsWith("/claude")) && !p.args.includes("--help")).map((p) => `${p.pasta.replace(casa, "~")} ${p.args.slice(p.args.findIndex((a) => a.endsWith("/claude")) + 1).join(" ")}`.trim()).sort();
async function fecharODriver() {
  driver?.kill();
  driver = null;
  await ate("a porta livre", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => false, () => true));
}
/** O app morre à força, como numa queda; as CLIs vão com o terminal dele. */
async function derrubar() {
  for (const p of daCasa().filter((x) => x.exe === binario)) process.kill(p.pid, "SIGKILL");
  await ate("as CLIs saírem com o app", () => clis().length === 0);
  await fecharODriver();
}
/** Fechar a janela, como a pessoa: a pergunta, e encerrar. */
async function fecharPelaJanela() {
  await js(`window.dispatchEvent(new Event("tenancy:sair"));`);
  await clicar("Encerrar e sair").catch(() => {});
  await ate("o app sair", () => !daCasa().some((x) => x.exe === binario));
  await fecharODriver();
}
async function novaNo(pasta) {
  await clicar("Nova sessão");
  await clicar("outra pasta");
  // Com a cara nova, o caminho fica numa aba de dentro.
  await js(`[...document.querySelectorAll(".campo-da-pasta [role=tab]")].find((b) => b.textContent === "escrever o caminho")?.click();`);
  await ate("o campo da pasta", () => js(`const c = document.querySelector('input[aria-label="pasta"]'); if (!c) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(c, arguments[0]); c.dispatchEvent(new Event("input", { bubbles: true })); return true;`, pasta));
  await clicar("Claude");
  await clicar("Abrir");
}
/** As sessões que já se ofereceram para retomar, e a espera de 1,5 s que mostra que nada subiu depois. */
async function reabriu() {
  await abrirApp();
  await clicar("Sessões");
  await ate("as sessões na lista", () => js(`return document.querySelectorAll("[data-sessao]").length === 2;`));
  await espera(1500);
  return clis();
}
async function retomarAsDuas() {
  for (const i of [0, 1]) {
    await js(`document.querySelectorAll("[data-sessao]")[arguments[0]].click();`, i);
    await clicar("retomar onde parou");
    await ate("a CLI de volta", () => clis().length === i + 1);
  }
  await espera(600);
}

try {
  await abrirApp();
  await js(`localStorage.setItem("tenancy.escolhas", JSON.stringify({ modoAvancado: true }));`);
  await espera(300);
  await js(`location.reload();`);
  await espera(800);
  await ate("a janela de novo", () => ha(".janela"));
  await novaNo(ATELIE);
  await ate("a primeira CLI", () => clis().length === 1);
  await novaNo(join(casa, "Brain"));
  await ate("a segunda CLI", () => clis().length === 2);
  await espera(600);
  await derrubar();

  passa("com a cara de hoje, as duas que caíram esperam o clique", (await reabriu()).length === 0 && (await textos()).includes("retomar"));
  await clicar("Ajustes");
  passa("com a cara de hoje, os Ajustes não têm a parte nova", !(await ha("[data-regiao$=por-cerebro]")));
  await clicar("Cara nova");
  await clicar("A sua IA");
  await ate("a parte por cérebro", () => ha("[data-regiao=caiu-por-cerebro]"));
  passa("cada cérebro nasce perguntando e esperando", (await valor("A ajudante: Ateliê")) === "pergunta" && (await valor("A ajudante: Loja")) === "pergunta" && (await valor("A sessão que caiu: Ateliê")) === "espera" && (await valor("A sessão que caiu: Pessoal")) === "espera");
  passa("no Pessoal a ajudante não tem o que desligar", (await valor("A ajudante: Pessoal")) === null && (await textos()).includes("No seu espaço, ela sempre pergunta."));
  await clicar("Sessões");
  await retomarAsDuas();
  await derrubar();

  passa("com a cara nova e sem escolha, as duas que caíram esperam o clique", (await reabriu()).length === 0);
  await clicar("Ajustes");
  await clicar("A sua IA");
  await escolher("A sessão que caiu: Ateliê", "continua");
  await js(`document.querySelector("[data-regiao=ajudante-por-cerebro]").scrollIntoView();`);
  await espera(300);
  await foto("1-por-cerebro");
  passa("a escolha é só daquele cérebro", (await valor("A sessão que caiu: Ateliê")) === "continua" && (await valor("A sessão que caiu: Pessoal")) === "espera" && (await valor("A sessão que caiu: Loja")) === "espera");
  passa("escolher não abre nada na hora", clis().length === 0);
  await clicar("Sessões");
  await retomarAsDuas();
  await derrubar();

  await abrirApp();
  await ate("a do Ateliê de volta", () => clis().length === 1);
  await ate("o recado", async () => (await textos()).includes("tinha caído e voltou sozinha, na última conversa da pasta dela. Confira se é a mesma."));
  await clicar("Sessões");
  await espera(1500);
  const voltou = clis();
  passa("só a do Ateliê voltou sozinha, na última conversa da pasta", voltou.length === 1 && voltou[0] === "~/Espaços/Ateliê --continue", voltou.join(" | "));
  passa("a do Pessoal espera o clique", await js(`document.querySelectorAll("[data-sessao]")[1].click(); return true;`) && (await ate("a faixa", () => js(`return [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "retomar onde parou");`))));
  let pedido = null;
  try {
    pedido = readFileSync(join(casa, "pedido.txt"), "utf8");
  } catch {
    // Nada foi escrito na CLI, que é o certo.
  }
  passa("nada se escreveu na CLI que voltou", pedido === null);
  await js(`document.querySelectorAll("[data-sessao]")[0].click();`);
  await espera(600);
  await foto("2-voltou-sozinha");
  await fecharPelaJanela();

  passa("a que fechou junto com o app não caiu: espera o clique", (await reabriu()).length === 0);
  await retomarAsDuas();
  await clicar("Ajustes");
  await clicar("Cara nova");
  await ate("a janela de hoje", () => ha(".lateral"));
  await espera(2500);
  await derrubar();
  passa("desligada a cara nova, com a escolha gravada, nada volta sozinho", (await reabriu()).length === 0);
  await foto("3-cara-de-hoje");
  await derrubar();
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
