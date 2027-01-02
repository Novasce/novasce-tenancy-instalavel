// A prova da lateral que se arrasta, no app de verdade, no Linux: nas duas caras, puxar a borda com o
// ponteiro muda a largura, e a CLI que está no meio de uma resposta recebe um tamanho só, segue
// trabalhando e não perde linha; dois cliques voltam à de fábrica; o teclado faz o mesmo; a largura cede
// à janela pequena sem se apagar, volta depois de fechar e abrir, e valor torto cai na de fábrica.
// CLI de mentira, casa temporária, nenhuma conta.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/lateral-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "lateral-fotos"));
const PORTA = Number(process.env.PORTA ?? 4474);
const LINHAS = 160;
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
for (const p of [fotos, join(casa, ".local/bin"), join(casa, "Brain/_meta"), join(casa, "Brain/repos/atelie-site/.git")]) mkdirSync(p, { recursive: true });
writeFileSync(join(casa, ".profile"), 'PATH="$HOME/.local/bin:$PATH"\nPS1="lia$ "\n');
// Responde devagar, uma linha numerada a cada 50 ms, e anota cada tamanho que o terminal lhe deu.
writeFileSync(
  join(casa, ".local/bin/claude"),
  `#!/usr/bin/env node
const { appendFileSync } = require("node:fs");
if (process.argv[2]?.startsWith("--") && process.argv.length === 3) { console.log(process.argv[2] === "--version" ? "9.9.9" : "--model --effort --continue"); process.exit(); }
const anotar = (f, t) => appendFileSync(process.env.HOME + "/" + f, t + "\\n");
const tamanho = () => anotar("tamanhos.txt", process.stdout.columns + "x" + process.stdout.rows);
anotar("pids.txt", String(process.pid));
tamanho();
process.stdout.on("resize", tamanho);
process.stdin.setRawMode(true);
process.stdin.on("data", () => {});
let n = 0;
const vez = setInterval(() => {
  process.stdout.write("parte " + ++n + " da resposta\\r\\n");
  anotar("escritas.txt", String(n));
  if (n === ${LINHAS}) { clearInterval(vez); process.stdout.write("fim da resposta\\r\\n"); }
}, 50);
`,
);
chmodSync(join(casa, ".local/bin/claude"), 0o755);

const env = { ...process.env, HOME: casa, XDG_DATA_HOME: join(casa, ".local/share"), XDG_CONFIG_HOME: join(casa, ".config"), XDG_CACHE_HOME: join(casa, ".cache"), SHELL: "/bin/bash", WEBKIT_DISABLE_DMABUF_RENDERER: "1", LIBGL_ALWAYS_SOFTWARE: "1", NO_AT_BRIDGE: "1", TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" };
for (const k of Object.keys(env)) if (/^(ANTHROPIC|CLAUDE|OPENAI|CODEX|TENANCY)/.test(k)) delete env[k];
const driver = spawn("WebKitWebDriver", [`--port=${PORTA}`], { env, stdio: "ignore" });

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
const js = (script, ...args) => http("POST", `/session/${s}/execute/sync`, { script, args });
const ate = async (nome, f, ms = 15_000) => {
  for (const fim = Date.now() + ms; ; await espera(60)) {
    const v = await f();
    if (v) return v;
    if (Date.now() > fim) throw new Error(`não aconteceu: ${nome}`);
  }
};
const ha = (seletor) => js(`return !!document.querySelector(arguments[0]);`, seletor);
const clicar = (rotulo, onde = "body") =>
  ate(`o botão ${rotulo}`, () => js(`const b = [...document.querySelectorAll(arguments[1] + " button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim() === arguments[0] && !x.disabled); if (b) b.click(); return !!b;`, rotulo, onde));
const foto = async (nome) => writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64"));
const linhasDe = (nome) => (existsSync(join(casa, nome)) ? readFileSync(join(casa, nome), "utf8").split("\n").filter(Boolean) : []);
const medidas = () => js(`const l = document.querySelector("[data-regiao=lateral]").getBoundingClientRect(), c = document.querySelector(".conteudo").getBoundingClientRect(), b = document.querySelector(".borda-da-lateral"); return { lateral: l.width, pagina: c.right - l.right + (document.querySelector("[data-cara]") ? 8 : 0), valor: [b.ariaValueMin, b.ariaValueNow, b.ariaValueMax].join(" "), rola: document.documentElement.scrollWidth > innerWidth };`);
const janela = async (width) => {
  await http("POST", `/session/${s}/window/rect`, { width, height: 728 });
  await ate(`a janela de ${width}`, () => js(`return innerWidth === arguments[0];`, width));
  await espera(250);
};
const naBorda = () => js(`const r = document.querySelector(".borda-da-lateral").getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: 400 };`);
const acoes = (actions) => http("POST", `/session/${s}/actions`, { actions: [{ type: "pointer", id: "mouse", parameters: { pointerType: "mouse" }, actions }] });
/** Puxa a borda em muitos passos, como uma mão; `antesDeSoltar` olha com ela ainda apertada. */
async function arrastar(dx, antesDeSoltar) {
  const { x, y } = await naBorda();
  const largura = await js(`return innerWidth;`);
  const passos = 24;
  const mover = (n) => ({ type: "pointerMove", duration: 20, origin: "viewport", x: Math.min(largura - 4, Math.max(4, Math.round(x + (dx * n) / passos))), y });
  await acoes([mover(0), { type: "pointerDown", button: 0 }, ...Array.from({ length: passos }, (_, i) => mover(i + 1))]);
  await antesDeSoltar?.();
  await acoes([{ type: "pointerUp", button: 0 }]);
  await espera(250);
}
const doisCliques = async () => {
  const { x, y } = await naBorda();
  const clique = [{ type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }];
  await acoes([{ type: "pointerMove", duration: 0, origin: "viewport", x, y }, ...clique, ...clique]);
  await espera(250);
};
const TECLAS = { ArrowLeft: "\ue012", ArrowRight: "\ue014", Home: "\ue011", End: "\ue010", Enter: "\ue007" };
const teclar = async (nome) => {
  await js(`document.querySelector(".borda-da-lateral").focus();`);
  await http("POST", `/session/${s}/actions`, { actions: [{ type: "key", id: "teclado", actions: [{ type: "keyDown", value: TECLAS[nome] }, { type: "keyUp", value: TECLAS[nome] }] }] });
  await espera(250);
};
/** A tecla presa: o WebDriver não repete uma que já está apertada, e por isso ela vem da própria página. */
const prender = async (key, vezes, antesDeSoltar) => {
  const tecla = (tipo, repeat) => js(`document.querySelector(".borda-da-lateral").dispatchEvent(new KeyboardEvent(arguments[0], { key: arguments[1], repeat: arguments[2], bubbles: true, cancelable: true }));`, tipo, key, repeat);
  await js(`document.querySelector(".borda-da-lateral").focus();`);
  for (let i = 0; i < vezes; i++) {
    await tecla("keydown", i > 0);
    await espera(40);
  }
  await antesDeSoltar();
  await tecla("keyup", false);
  await espera(250);
};
const guardada = () => js(`return JSON.parse(localStorage.getItem("tenancy.escolhas"))?.larguraDaLateral ?? null;`);
const recarregar = async (escolhas) => {
  await js(`localStorage.setItem("tenancy.escolhas", arguments[0]); location.reload();`, JSON.stringify({ modoAvancado: true, tema: "claro", ...escolhas }));
  await espera(600);
  await ate("a janela", () => ha(".borda-da-lateral"));
};
async function abrirApp() {
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: join(raiz, "target/debug/novasce-tenancy"), args: [] } } } })).sessionId;
  await ate("a janela", () => ha(".janela"));
}
/** Cada linha do terminal, rolando do começo ao fim: o xterm só desenha as que estão à vista. */
async function textoInteiro() {
  const vistas = new Set();
  const viu = async () => (await js(`return [...document.querySelectorAll(".xterm-rows > div")].map((l) => l.textContent.replace(/\\u00a0/g, " ").trimEnd());`)).forEach((l) => vistas.add(l));
  const rolar = (delta) => js(`document.querySelector(".xterm-screen").dispatchEvent(new WheelEvent("wheel", { deltaY: arguments[0], bubbles: true, cancelable: true }));`, delta);
  for (let i = 0; i < 90; i++) {
    await viu();
    if (vistas.has("parte 1 da resposta") && i > 3) break;
    await rolar(-200);
    await espera(40);
  }
  for (let i = 0; i < 60; i++) await rolar(2000);
  await espera(150);
  await viu();
  return vistas;
}

async function numaCara(nova, fabrica) {
  const cara = nova ? "na cara nova" : "na cara de hoje";
  const n = nova ? "nova" : "hoje";
  for (const f of ["tamanhos.txt", "pids.txt", "escritas.txt"]) rmSync(join(casa, f), { force: true });
  await recarregar({ caraNova: nova });
  await janela(1264);
  const deFabrica = await medidas();
  passa(`${cara}, a lateral nasce com a largura de fábrica`, deFabrica.lateral === fabrica && (await guardada()) === null, `${deFabrica.lateral} px, ${deFabrica.valor}`);

  await clicar("Nova sessão");
  await clicar("Claude");
  await clicar("Abrir");
  await ate("a resposta começar", () => linhasDe("escritas.txt").length > 5);
  await espera(300);
  await foto(`${n}-2-fabrica`);

  // No meio da resposta, a pessoa puxa a borda.
  const antes = { tamanhos: linhasDe("tamanhos.txt").length, escritas: linhasDe("escritas.txt").length };
  let comElaNaMao;
  await arrastar(96, async () => (comElaNaMao = { ...(await medidas()), tamanhos: linhasDe("tamanhos.txt").length }));
  const depois = await medidas();
  const escritas = linhasDe("escritas.txt").length;
  passa(`${cara}, puxar a borda muda a largura enquanto a pessoa puxa`, comElaNaMao.lateral === fabrica + 96 && depois.lateral === fabrica + 96, `${fabrica} para ${depois.lateral} px`);
  passa(`${cara}, arrastar em 24 passos manda um tamanho só à CLI, ao soltar`, comElaNaMao.tamanhos === antes.tamanhos && linhasDe("tamanhos.txt").length === antes.tamanhos + 1, linhasDe("tamanhos.txt").slice(antes.tamanhos - 1).join(" para "));
  passa(`${cara}, a CLI estava no meio da resposta`, antes.escritas < LINHAS && escritas > antes.escritas && escritas < LINHAS, `da linha ${antes.escritas} à ${escritas}, de ${LINHAS}`);
  passa(`${cara}, a largura fica guardada`, (await guardada()) === fabrica + 96);

  await arrastar(-600);
  const minima = await medidas();
  await foto(`${n}-1-minima`);
  await arrastar(900);
  const maxima = await medidas();
  await foto(`${n}-3-maxima`);
  passa(`${cara}, a borda para no mínimo e no máximo`, minima.lateral === 200 && maxima.lateral === (nova ? 417 : 391) && !minima.rola && !maxima.rola, `${minima.lateral} e ${maxima.lateral} px, com a página em ${maxima.pagina} px`);

  await janela(1024);
  const pequena = await medidas();
  passa(`${cara}, na janela de 1024 ela cede: a página fica como é hoje, e a escolha continua`, pequena.lateral === 228 && pequena.pagina === 796 && !pequena.rola && (await guardada()) === maxima.lateral, `lateral ${pequena.lateral}, página ${pequena.pagina}, guardada ${await guardada()}`);
  await foto(`${n}-4-janela-1024`);
  await janela(1264);
  passa(`${cara}, de volta à janela larga, a escolha volta`, (await medidas()).lateral === maxima.lateral);

  await doisCliques();
  const voltou = await medidas();
  passa(`${cara}, dois cliques voltam à de fábrica`, voltou.lateral === fabrica && (await guardada()) === null, `${voltou.lateral} px`);

  const antesDasTeclas = linhasDe("tamanhos.txt").length;
  let comElaPresa;
  await prender("ArrowLeft", 3, async () => (comElaPresa = { ...(await medidas()), tamanhos: linhasDe("tamanhos.txt").length }));
  const tresPassos = await medidas();
  passa(`${cara}, três passos com a seta presa dão um tamanho só`, tresPassos.lateral === Math.max(200, fabrica - 48) && comElaPresa.lateral === tresPassos.lateral && comElaPresa.tamanhos === antesDasTeclas && linhasDe("tamanhos.txt").length === antesDasTeclas + 1, `${tresPassos.lateral} px`);
  await teclar("End");
  const fim = await medidas();
  await teclar("Home");
  const comeco = await medidas();
  await teclar("ArrowRight");
  const passo = await medidas();
  passa(`${cara}, Home, End e a seta vão ao mínimo, ao máximo e um passo`, comeco.lateral === 200 && fim.lateral === maxima.lateral && passo.lateral === 216, `${comeco.valor}; ${fim.valor}; ${passo.valor}`);
  await foto(`${n}-5-foco`);
  await teclar("Enter");
  passa(`${cara}, Enter volta à de fábrica`, (await medidas()).lateral === fabrica && (await guardada()) === null);

  await ate("o fim da resposta", () => linhasDe("escritas.txt").length === LINHAS, 20_000);
  await espera(400);
  const texto = await textoInteiro();
  const faltam = Array.from({ length: LINHAS }, (_, i) => `parte ${i + 1} da resposta`).filter((l) => !texto.has(l));
  passa(`${cara}, a mesma CLI chegou ao fim e nenhuma linha se perdeu`, linhasDe("pids.txt").length === 1 && existsSync(`/proc/${linhasDe("pids.txt")[0]}`) && texto.has("fim da resposta") && !faltam.length, `${LINHAS - faltam.length} de ${LINHAS}${faltam.length ? `; falta ${faltam.slice(0, 3).join(", ")}` : ""}`);

  await recarregar({ caraNova: nova, larguraDaLateral: 300 });
  const lembrada = (await medidas()).lateral;
  const tortas = [];
  for (const larguraDaLateral of [9999, -5, 12, "300", null, {}]) {
    await recarregar({ caraNova: nova, larguraDaLateral });
    tortas.push((await medidas()).lateral);
  }
  passa(`${cara}, a guardada vale ao abrir e a torta volta à de fábrica`, lembrada === 300 && tortas.every((l) => l === fabrica), `${lembrada}; ${tortas.join(" ")}`);
}

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  await abrirApp();
  await numaCara(false, 228);
  await numaCara(true, 254);

  await janela(1264);
  await arrastar(40);
  await http("DELETE", `/session/${s}`);
  await espera(500);
  await abrirApp();
  await janela(1264);
  passa("fechou e abriu: a largura é a que a pessoa deixou", (await medidas()).lateral === 294, `${(await medidas()).lateral} px`);
  await http("DELETE", `/session/${s}`);
} catch (e) {
  passa("a prova correu até o fim", false, e.message);
  await foto("falha").catch(() => {});
} finally {
  driver.kill();
  rmSync(casa, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(`${resultados.filter(Boolean).length} de ${resultados.length}`);
process.exit(resultados.every(Boolean) ? 0 : 1);
