// A prova de "A IA escolhe quem responde" no app de verdade, no Linux: desligada, a Nova sessão é a
// de antes; ligada, a sugestão aparece sem mexer na folha, o toque preenche, a CLI abre com o modelo
// e o esforço vistos e recebe o pedido; o que a pessoa fixa vence; o preço sai dos registros de
// mentira pela tabela do app; e o texto do pedido não fica em arquivo nenhum do app.
// CLI de mentira, casa temporária, nenhuma conta.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/quem-responde-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "quem-responde-fotos"));
const PORTA = Number(process.env.PORTA ?? 4466);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
const registros = join(casa, ".claude/projects/-casa-Brain");
for (const p of [fotos, registros, join(casa, ".local/bin"), join(casa, "Brain/_meta")]) mkdirSync(p, { recursive: true });
writeFileSync(join(casa, ".profile"), 'PATH="$HOME/.local/bin:$PATH"\nPS1="lia$ "\n');
symlinkSync(join(raiz, "scripts/linux/cli-de-mentira.mjs"), join(casa, ".local/bin/claude"));
// Cinco sessões em cada modelo, com um milhão de tokens de entrada: o preço da tabela aparece redondo.
for (const modelo of ["claude-sonnet-5-6", "claude-opus-5-6"])
  for (let i = 0; i < 5; i++) {
    const quando = (min) => new Date(Date.now() - (24 * 60 * (i + 1) - min) * 60_000).toISOString();
    const linha = (n) => JSON.stringify({ type: "assistant", timestamp: quando(n), cwd: join(casa, "Brain"), requestId: `r${n}`, message: { id: `m${n}`, model: modelo, usage: { input_tokens: 500_000, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } });
    writeFileSync(join(registros, `${modelo}-${i}.jsonl`), `${linha(0)}\n${linha(5)}\n`);
  }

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
  for (const fim = Date.now() + ms; ; await espera(80)) {
    const v = await f();
    if (v) return v;
    if (Date.now() > fim) throw new Error(`não aconteceu: ${nome}`);
  }
};
const ha = (seletor) => js(`return !!document.querySelector(arguments[0]);`, seletor);
const clicar = (rotulo, onde = "body") =>
  ate(`o botão ${rotulo}`, () => js(`const b = [...document.querySelectorAll(arguments[1] + " button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim() === arguments[0] && !x.disabled && x.getClientRects().length); if (b) b.click(); return !!b;`, rotulo, onde));
const regiao = (nome) => js(`return document.querySelector("[data-regiao=" + arguments[0] + "]")?.textContent ?? "";`, nome);
const foto = async (nome) => writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64"));
const escrever = (seletor, texto) =>
  js(`const e = document.querySelector(arguments[0]); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value").set.call(e, arguments[1]); e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true }));`, seletor, texto);
const pedir = async (texto, diz) => {
  await escrever("textarea[aria-label=pedido]", texto);
  await ate(`a sugestão dizer ${diz}`, async () => (await regiao("sugestao-quem")).includes(diz));
};
const folha = () => js(`return [document.querySelector("[role=radio][aria-checked=true]").textContent, ...["modelo", "esforço"].map((n) => document.querySelector("[aria-label='" + n + "']")?.value ?? null)].join("|");`);
const lugares = () => js(`return JSON.stringify([...document.querySelectorAll(".folha, .folha > *, .sugestao *")].map((e) => { const r = e.getBoundingClientRect(); return [e.className || e.tagName, r.x, r.y, r.width, r.height]; }).filter(([n]) => !["STRONG", "INPUT", "comando-livre"].includes(n)));`);
const cortado = () => js(`return [...document.querySelectorAll(".sugestao p")].filter((e) => e.scrollHeight > e.clientHeight).map((e) => e.textContent).join(" / ");`);
const ler = (nome) => (existsSync(join(casa, nome)) ? readFileSync(join(casa, nome), "utf8") : "");
/** Os arquivos da casa com este texto; o pedido.txt é da CLI de mentira. */
const comOTexto = (texto, pasta = casa) =>
  readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
    const c = join(pasta, e.name);
    if (e.isDirectory()) return comOTexto(texto, c);
    return e.isFile() && e.name !== "pedido.txt" && readFileSync(c).includes(texto) ? [c.slice(casa.length + 1)] : [];
  });

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: join(raiz, "target/debug/novasce-tenancy"), args: [] } } } })).sessionId;
  await ate("a janela", () => ha(".janela"));
  await js(`localStorage.setItem("tenancy.escolhas", JSON.stringify({ modoAvancado: true, tema: "claro", iaEscolhe: true })); location.reload();`);
  await espera(600);
  await clicar("Nova sessão");
  await ate("a folha", () => ha(".folha"));
  passa("com a cara de hoje, a folha é a de antes mesmo com a escolha ligada", !(await ha(".quem-responde, textarea")));
  await js(`localStorage.setItem("tenancy.escolhas", JSON.stringify({ modoAvancado: true, tema: "claro", caraNova: true })); location.reload();`);
  await espera(600);
  await clicar("Nova sessão");
  await ate("a folha", () => ha(".folha"));
  passa("com a cara nova, nasce desligada", !(await ha(".quem-responde, textarea")));

  await clicar("Ajustes", ".cn-menu");
  await clicar("A sua IA", ".aj-abas");
  await clicar("A IA escolhe quem responde");
  await ate("os assuntos livres", () => js(`return [...document.querySelectorAll("[data-regiao=quem-responde] .chip")].every((b) => !b.disabled);`));
  await espera(300);
  await foto("1-ajustes");
  await clicar("Nova sessão");
  await ate("a caixa do pedido", () => ha("textarea[aria-label=pedido]"));
  await ate("as CLIs", async () => !(await regiao("clis")).includes("conferindo"));
  const antes = await folha();
  const vazia = await lugares();

  await pedir("Faz um app de caderno", "médio");
  const preco = await ate("o preço", async () => ((await regiao("sugestao-preco")).includes("US$") ? regiao("sugestao-preco") : ""));
  passa("o preço é a média das sessões da pessoa, pela tabela do app", /^Suas 5 sessões com o Sonnet .* US\$ 2 cada\. Com o Opus, US\$ 4\./.test(preco), preco);
  passa("sugerir não mexe na folha", (await folha()) === antes, antes);
  passa("nada saiu do lugar quando a sugestão chegou", (await lugares()) === vazia);
  passa("nenhum texto da sugestão sai cortado", !(await cortado()), await cortado());
  const abrirAVista = () => js(`const r = [...document.querySelectorAll(".folha button")].find((b) => b.textContent.trim() === "Abrir").getBoundingClientRect(); return Math.round(r.bottom);`);
  const comEscolha = await abrirAVista();
  await js(`document.querySelector(".quem-responde").style.display = "none"; document.querySelector(".folha").style.width = "480px"; document.querySelector(".folha").style.paddingRight = "22px";`);
  passa("na janela larga, o Abrir fica onde sempre esteve", (await abrirAVista()) === comEscolha, `${comEscolha} px`);
  await js(`document.querySelector(".quem-responde").style.display = ""; document.querySelector(".folha").removeAttribute("style");`);
  await foto("2-sugestao");

  await pedir("Troca a cor do botão", "mais leve");
  passa("sem fonte, não há número", !/\d/.test((await regiao("sugestao-preco")).replace("30 dias", "")), await regiao("sugestao-preco"));
  const texto = "Troca a cor do botão\nsegredo-de-exemplo";
  await pedir(texto, "mais leve");
  const avisoDaFolha = JSON.parse(await js(`const e = document.querySelector("[data-regiao=aviso-da-folha]"); return JSON.stringify({ texto: e.textContent, cabe: e.scrollHeight <= e.clientHeight, abrir: [...document.querySelectorAll(".folha button")].find((b) => b.textContent.trim() === "Abrir").disabled });`));
  passa("com o pedido escrito e sem IA, o aviso inteiro diz como abrir", avisoDaFolha.abrir && avisoDaFolha.cabe && avisoDaFolha.texto.endsWith("Para abrir sem IA, apague o pedido."), avisoDaFolha.texto);
  await clicar("Usar a sugestão");
  await ate("a folha preenchida", async () => (await folha()) === "Claude|haiku|baixo");
  await foto("3-usada");
  await clicar("Abrir");
  await ate("o pedido na CLI", () => ler("pedido.txt"));
  passa("a CLI abriu com o modelo e o esforço vistos", ler("argumentos.txt") === "--model\nhaiku\n--effort\nlow", ler("argumentos.txt").replaceAll("\n", " "));
  passa("o pedido chegou inteiro, fora dos argumentos", ler("pedido.txt") === texto);
  await espera(800);
  passa("o texto do pedido não ficou em arquivo nenhum do app", !comOTexto("segredo-de-exemplo").length, comOTexto("segredo-de-exemplo").join(", "));

  // A pessoa fixa, e a sugestão é outra.
  rmSync(join(casa, "argumentos.txt"));
  rmSync(join(casa, "pedido.txt"));
  await clicar("Nova sessão");
  await ate("as CLIs", async () => !(await regiao("clis")).includes("conferindo"));
  await clicar("Claude");
  await escrever("[aria-label=modelo]", "sonnet");
  await escrever("[aria-label='esforço']", "máximo");
  await pedir("Troca o nome no contrato", "Você marcou Contratos");
  passa("o que a pessoa fixou fica", (await folha()) === "Claude|sonnet|máximo" && (await regiao("sugestao-vale")) === "Vale o que você escolheu.", await folha());
  await foto("4-fixada");
  await clicar("Abrir");
  await ate("abrir, mesmo na mesma pasta", async () => {
    await js(`[...document.querySelectorAll("button")].find((b) => /mesma pasta/i.test(b.textContent))?.click();`);
    return ler("pedido.txt");
  });
  passa("e é com ela que a sessão abre", ler("argumentos.txt") === "--model\nsonnet\n--effort\nmax", ler("argumentos.txt").replaceAll("\n", " "));

  // A janela estreita, com as frases mais compridas que a regra monta.
  await clicar("Nova sessão");
  await pedir("Apague os registros velhos", "difícil de desfazer");
  await http("POST", `/session/${s}/window/rect`, { width: 1024, height: 728 });
  await ate("a janela estreita", () => js(`return innerWidth <= 1100;`), 4000);
  await js(`document.querySelector("[data-regiao=sugestao-quem]").lastChild.textContent += " O ChatGPT já usou 100% do limite, e o Gemini tem folga.";
    document.querySelector("[data-regiao=sugestao-preco]").textContent = "Suas 1.250 sessões com o Sonnet nos últimos 30 dias custariam pela API, em média, US$ 125 cada. Com o Opus, US$ 250. Não é uma cobrança: quem usa por assinatura paga só a mensalidade.";`);
  passa("na janela estreita, as frases mais compridas cabem", !(await cortado()) && (await js(`return document.documentElement.scrollWidth <= innerWidth && document.querySelector(".folha").getBoundingClientRect().right <= innerWidth;`)), await cortado());
  await js(`document.querySelector(".sugestao").scrollIntoView({ block: "center" });`);
  await foto("5-estreita");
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
