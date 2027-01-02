// A prova do campo da pasta na Nova sessão, no app de verdade, no Linux. Com a cara nova: a pasta
// escolhida à vista, as outras em botões, um toque troca, a que sumiu do disco não vira botão, duas com
// o mesmo nome se distinguem, nome comprido não estica nada e "outra pasta" tem tudo o que havia.
// Nas duas caras, abrir a folha e apertar Enter abre no mesmo lugar de sempre. Casa temporária, só o shell.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/pasta-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "pasta-fotos"));
const PORTA = Number(process.env.PORTA ?? 4478);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
const pasta = (p) => mkdirSync(join(casa, p), { recursive: true });
for (const p of [fotos, join(casa, "Brain/_meta")]) mkdirSync(p, { recursive: true });
writeFileSync(join(casa, ".bashrc"), 'PS1="lia$ "\n');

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
const ate = async (nome, f, ms = 12_000) => {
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
const campo = () => js(`const e = document.querySelector(".pasta-escolhida"); return [e.children[0].textContent, e.children[1].textContent].join(" em ");`);
const botoes = () => js(`return [...document.querySelectorAll(".pastas-em-botoes button")].map((b) => [b.children[0].textContent, b.children[1].textContent].join(" em "));`);
const lugares = () => js(`return JSON.stringify([...document.querySelectorAll(".folha, .folha > *, .campo-da-pasta > *")].map((e) => { const r = e.getBoundingClientRect(); return [e.className || e.tagName, r.x, r.y, r.width, r.height].join(" "); }));`);
const escrever = (seletor, texto) => js(`const e = document.querySelector(arguments[0]); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value").set.call(e, arguments[1]); e.dispatchEvent(new Event("input", { bubbles: true }));`, seletor, texto);
/** As pastas em que há um shell desta casa, a partir do `~`. */
const shells = () =>
  readdirSync("/proc").filter((p) => /^\d+$/.test(p)).flatMap((p) => {
    try {
      if (!readFileSync(`/proc/${p}/environ`, "utf8").includes(`HOME=${casa}`) || !/\bbash\b/.test(readFileSync(`/proc/${p}/cmdline`, "utf8"))) return [];
      return [readlinkSync(`/proc/${p}/cwd`).replace(casa, "~")];
    } catch {
      return [];
    }
  });
const novaSessao = async () => {
  await clicar("Nova sessão");
  await ate("a folha", () => ha(".folha"));
  await espera(400);
};
/** Abre a folha, não escolhe nada e aperta Enter num campo dela. */
async function enter() {
  await novaSessao();
  const antes = shells().length;
  const id = Object.values(await http("POST", `/session/${s}/element`, { using: "css selector", value: "input[aria-label=nome]" }))[0];
  await http("POST", `/session/${s}/element/${id}/value`, { text: "\ue007" });
  await ate("a sessão", () => ha("[data-regiao=cabeca-da-sessao]"));
  return ate("o shell", () => shells().length > antes && shells());
}
const recarregar = async (caraNova) => {
  await js(`localStorage.setItem("tenancy.escolhas", arguments[0]); location.reload();`, JSON.stringify({ modoAvancado: true, tema: "claro", caraNova }));
  await espera(700);
  await ate("a janela", () => ha(caraNova ? ".cn-menu" : ".lateral"));
};

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: join(raiz, "target/debug/novasce-tenancy"), args: [] } } } })).sessionId;
  await ate("a janela", () => ha(".janela"));
  await http("POST", `/session/${s}/window/rect`, { width: 1264, height: 900 });

  await recarregar(false);
  await novaSessao();
  passa("com a cara de hoje, a folha é a de antes", !(await ha(".campo-da-pasta")) && (await ha(".folha > .segmentado")) && (await ha(".vai-abrir")));
  const abrirDeHoje = await js(`return Math.round([...document.querySelectorAll(".folha button")].find((b) => b.textContent === "Abrir").getBoundingClientRect().y - document.querySelector(".folha").getBoundingClientRect().y);`);
  passa("com a cara de hoje, abrir e apertar Enter abre no brain", (await enter()).join() === "~/Brain", shells().join());

  // Uma pasta só: a do brain, que já é a escolhida.
  await recarregar(true);
  await novaSessao();
  passa("com uma pasta só, ela está à vista e não há botão repetido", (await campo()) === "Brain em ~/Brain" && !(await botoes()).length, await campo());
  const vazia = await lugares();
  const abrirDaNova = await js(`return Math.round([...document.querySelectorAll(".folha button")].find((b) => b.textContent === "Abrir").getBoundingClientRect().y - document.querySelector(".folha").getBoundingClientRect().y);`);
  passa("o Abrir fica onde estava", abrirDaNova === abrirDeHoje, `${abrirDaNova} e, na cara de hoje, ${abrirDeHoje} px`);
  await foto("1-uma-pasta");
  const comEnter = await enter();
  passa("com a cara nova, abrir e apertar Enter abre no brain", comEnter.length >= 2 && comEnter.every((p) => p === "~/Brain"), comEnter.join());

  // Três pastas: um toque troca, e a sessão abre nela.
  pasta("Brain/repos/atelie-site/.git");
  pasta("Brain/repos/atelie-api/.git");
  await novaSessao();
  passa("com três pastas, há três botões, e o brain segue escolhido", (await botoes()).length === 3 && (await campo()) === "Brain em ~/Brain", (await botoes()).join("; "));
  await foto("2-tres-pastas");
  await clicar("atelie-site", ".pastas-em-botoes");
  passa("um toque troca a pasta, e nada sai do lugar", (await campo()) === "atelie-site em ~/Brain/repos/atelie-site" && (await lugares()) === vazia && (await js(`return document.querySelector("[aria-pressed=true]").textContent;`)).startsWith("atelie-site"), await campo());
  await clicar("Abrir");
  await ate("o shell no atelie-site", () => shells().includes("~/Brain/repos/atelie-site"));
  passa("a sessão abre na pasta do botão", true);

  // Muitas pastas: nomes repetidos, um comprido, um espaço e uma que sumiu.
  pasta("Brain/repos/um-repositorio-de-nome-comprido-que-nao-caberia-num-botao-de-duas-colunas/.git");
  pasta("Espaços/Oficina/repos");
  for (let i = 1; i <= 9; i++) pasta(`Brain/repos/peca-${i}/.git`);
  pasta("Projetos/vitrine/atelie-site");
  pasta("some-depois");
  for (const caminho of ["~/Projetos/vitrine/atelie-site", "~/some-depois", "~/Brain/repos/um-repositorio-de-nome-comprido-que-nao-caberia-num-botao-de-duas-colunas"]) {
    await novaSessao();
    await clicar("outra pasta", ".campo-da-pasta");
    await clicar("escrever o caminho", ".campo-da-pasta");
    await escrever("input[aria-label=pasta]", caminho);
    await clicar("Abrir");
    await ate(`o shell em ${caminho}`, () => shells().includes(caminho));
  }
  passa("o caminho escrito em outra pasta abre como antes", true);
  // Os espaços se leem quando o app abre.
  await http("DELETE", `/session/${s}`);
  rmSync(join(casa, "some-depois"), { recursive: true });
  await espera(600);
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: join(raiz, "target/debug/novasce-tenancy"), args: [] } } } })).sessionId;
  await ate("a janela", () => ha(".cn-menu"));
  await http("POST", `/session/${s}/window/rect`, { width: 1264, height: 900 });
  await espera(900);
  await novaSessao();
  const muitas = await botoes();
  passa("com muitas, são seis: a última usada, o brain, o espaço e as mais recentes", muitas.length === 6 && muitas[0].startsWith("um-repositorio") && muitas[1].startsWith("Brain") && muitas[2].startsWith("Oficina"), muitas.join("; "));
  passa("a que sumiu do disco não vira botão", !muitas.some((b) => b.includes("some-depois")));
  const iguais = muitas.filter((b) => b.startsWith("atelie-site"));
  passa("duas com o mesmo nome dizem onde ficam", iguais.length === 2 && new Set(iguais).size === 2, iguais.join("; "));
  const caixas = await js(`return [...new Set([...document.querySelectorAll(".pastas-em-botoes button")].map((b) => { const r = b.getBoundingClientRect(); return Math.round(r.width) + "x" + Math.round(r.height); }))];`);
  passa("o nome comprido não estica o botão, e o campo ocupa o mesmo lugar", caixas.length === 1 && (await lugares()) === vazia, caixas.join());
  // O recado de que a sessão da pasta que sumiu não voltou.
  await js(`[...document.querySelectorAll("button")].find((b) => b.textContent === "Entendi")?.click();`);
  passa("nada vem escolhido além do brain", (await campo()) === "Brain em ~/Brain");
  await foto("3-muitas-pastas");

  await clicar(iguais.length ? "atelie-site, em " + iguais[0].split(" em ")[1] : "", ".pastas-em-botoes");
  await clicar("outra pasta", ".campo-da-pasta");
  await ate("a lista", () => ha(".campo-da-pasta .lista-de-lugares button"));
  passa("a lista aberta ocupa o lugar dos botões", (await lugares()) === vazia);
  await escrever("input[aria-label=filtrar]", "peca-7");
  await foto("4-outra-pasta");
  await clicar("peca-7", ".campo-da-pasta");
  passa("o filtro e a lista inteira continuam", (await campo()) === "peca-7 em ~/Brain/repos/peca-7", await campo());
  await clicar("recentes", ".campo-da-pasta");
  passa("as recentes também", (await js(`return [...document.querySelectorAll(".lugar")].map((b) => b.textContent).join("; ");`)).includes("vitrine/atelie-site"));
  await clicar("voltar aos botões", ".campo-da-pasta");
  passa("fechar a lista guarda a escolha", (await campo()).startsWith("peca-7"));
  await http("POST", `/session/${s}/window/rect`, { width: 1024, height: 728 });
  await espera(400);
  passa("na janela de 1024 nada passa da folha", await js(`const f = document.querySelector(".folha").getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".campo-da-pasta *")].every((e) => e.getBoundingClientRect().right <= f.right);`));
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
