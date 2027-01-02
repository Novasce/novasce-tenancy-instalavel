// A prova dos Cérebros e habilidades no app de verdade, no Linux: uma casa temporária com o
// Pessoal e dois espaços, a CLI de mentira e um servidor falso neste computador. Confere no
// disco que instalar só faz nascer o arquivo dito, que nada se grava por cima, que Desfazer
// tira só o que ninguém mexeu, e que o pedido chega na sessão que já estava aberta.
// Precisa do mesmo que o `p3-app.mjs`; num computador em uso, dentro de um `dbus-run-session`.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/cerebros-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "cerebros-fotos"));
const PORTA = Number(process.env.PORTA ?? 4479);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
mkdirSync(fotos, { recursive: true });
mkdirSync(join(casa, ".local/bin"), { recursive: true });
writeFileSync(join(casa, ".profile"), 'PATH="$HOME/.local/bin:$PATH"\nPS1="lia$ "\n');
symlinkSync(join(raiz, "scripts/linux/cli-de-mentira.mjs"), join(casa, ".local/bin/claude"));

const por = (caminho, texto) => {
  mkdirSync(dirname(join(casa, caminho)), { recursive: true });
  writeFileSync(join(casa, caminho), texto);
};
const ver = (caminho) => (existsSync(join(casa, caminho)) ? readFileSync(join(casa, caminho), "utf8") : null);
const skill = (cerebro, nome) => `${cerebro}/.agents/skills/${nome}/SKILL.md`;
const ATELIE = "Espaços/Ateliê";
const LOJA = "Espaços/Loja";
const MOLDURA = "---\nname: conferir-moldura\ndescription: Confere a medida da moldura antes do corte.\n---\n# Conferir a moldura\n\n1. Ler a medida no pedido.\n2. Comparar com a tabela.\n3. Dizer o que falta, sem cortar nada.\n";
por("Brain/CLAUDE.md", "# Regras\n");
por("Brain/Notas/Encomendas.md", "- caderno verde\n");
por(skill("Brain", "conferir-moldura"), MOLDURA);
por("Brain/.agents/skills/conferir-moldura/tabela.csv", "40,60\n");
por(skill("Brain", "anotada às pressas"), "Separar o papel e a cola antes de começar.\n");
por(`${ATELIE}/AGENTS.md`, "# Regras do ateliê\n");
por(`${ATELIE}/Materiais.md`, "- linho\n");
por(`${LOJA}/Preços.md`, "- caderno: 40\n");
por(skill(LOJA, "conferir-moldura"), MOLDURA.replace("Comparar com a tabela.", "Comparar com a tabela nova da loja."));
/** Tudo o que há nos três cérebros, para conferir que só mudou o que devia. */
const disco = () => Object.fromEntries(["Brain", ATELIE, LOJA].flatMap((c) => readdirSync(join(casa, c), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(casa.length + 1)).sort().map((c) => [c, ver(c)])));
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const parte = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const chave = `${parte({ alg: "none" })}.${parte({ sub: "p-lia", exp: Math.floor(Date.now() / 1000) + 3600 })}.prova`;
const linhas = [{ id: "l-1", slug: "ATELIE", kind: "CASA", nome: "Ateliê", markKey: "atelie", papel: "ADMIN" }];
const RESPOSTAS = {
  "/auth/login": { token: chave },
  "/auth/me": { id: "p-lia", name: "Lia Pereira", email: "lia@exemplo.invalid", role: "ADMIN", casaAccess: true, linhas },
  "/lines/minhas": linhas,
  "/hoje/fecho": { dia: new Date().toISOString().slice(0, 10), itens: [] },
  "/tasks": [],
  "/tasks/review/blocos": { devolvidos: [] },
};
const metodos = new Set();
const servidor = createServer((q, r) => {
  const rota = q.url.replace("/api/v1", "").split("?")[0];
  if (rota !== "/auth/login") metodos.add(q.method);
  const achou = Object.hasOwn(RESPOSTAS, rota);
  r.writeHead(achou ? 200 : 404, { "content-type": "application/json" }).end(JSON.stringify(achou ? { data: RESPOSTAS[rota], message: "ok" } : { message: "Not Found" }));
});
const portaDoServidor = await new Promise((pronto) => servidor.listen(0, "127.0.0.1", () => pronto(servidor.address().port)));
mkdirSync(join(casa, ".config/novasce"), { recursive: true });
writeFileSync(join(casa, ".config/novasce/tenancy.json"), JSON.stringify({ api: `http://127.0.0.1:${portaDoServidor}/api/v1`, web: `http://127.0.0.1:${portaDoServidor}` }));

const env = { ...process.env, HOME: casa, XDG_DATA_HOME: join(casa, ".local/share"), SHELL: "/bin/bash", WEBKIT_DISABLE_DMABUF_RENDERER: "1", LIBGL_ALWAYS_SOFTWARE: "1", NO_AT_BRIDGE: "1", TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" };
delete env.TENANCY_API;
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
  for (const fim = Date.now() + ms; ; await espera(100)) {
    const v = await f();
    if (v) return v;
    if (Date.now() > fim) throw new Error(`não aconteceu: ${nome}`);
  }
};
const ha = (seletor) => js(`return !!document.querySelector(arguments[0]);`, seletor);
const clicar = (rotulo, onde = "body") =>
  ate(`o botão ${rotulo}`, () => js(`const b = [...document.querySelectorAll(arguments[1] + " button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim() === arguments[0] && !x.disabled); if (b) b.click(); return !!b;`, rotulo, onde));
const foto = async (nome) => writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64"));
async function digitar(campo, valor) {
  const id = Object.values(await http("POST", `/session/${s}/element`, { using: "css selector", value: `input[name=${campo}]` }))[0];
  await http("POST", `/session/${s}/element/${id}/value`, { text: valor });
}
async function abrirApp() {
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: join(raiz, "target/debug/novasce-tenancy"), args: [] } } } })).sessionId;
  await ate("a janela", () => ha(".janela"));
}
const textos = (seletor) => js(`return [...document.querySelectorAll(arguments[0])].map((x) => x.textContent);`, seletor);
const escrever = (rotulo, valor, tipo = "input") =>
  js(`const c = document.querySelector('[aria-label="' + arguments[0] + '"]'); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(c), "value").set.call(c, arguments[1]); c.dispatchEvent(new Event(arguments[2], { bubbles: true }));`, rotulo, valor, tipo);
const destino = (qual) => ate(`o destino ${qual}`, () => ha(`[data-destino=${qual}]`));
const parado = (rotulo) => js(`return [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent).trim() === arguments[0]).disabled;`, rotulo);
const sessoes = () => js(`return document.querySelectorAll("[data-sessao]").length;`);
const pedido = () => ver("pedido.txt");
const recado = () => js(`return document.querySelector("[data-regiao=recado]")?.textContent ?? "";`);
const cabe = () => js(`const r = document.querySelector("[role=dialog]").getBoundingClientRect(); return r.top >= 20 && r.bottom <= innerHeight - 20;`);
const marcarOSim = () => js(`document.querySelector(".cn-hb-sim input").click();`);

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  await abrirApp();
  await ate("a tela de entrar", () => ha("input[name=email]"));
  await digitar("email", "lia@exemplo.invalid");
  await digitar("senha", "senha-inventada-na-prova");
  await clicar("Entrar", "form");
  await clicar("Ajustes");
  await clicar("Modo avançado");
  passa("com a cara de hoje, a página não existe", !(await js(`return [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Cérebros e habilidades");`)));
  await clicar("Cara nova");
  await ate("a janela nova", () => ha(".cn-menu"));
  const comeco = disco();

  await clicar("Cérebros e habilidades", ".cn-menu");
  await ate("os cérebros", () => ha("[data-cerebro]"));
  const contas = await textos("[data-regiao=conta-do-cerebro]");
  passa("o Pessoal e os dois espaços, com a conta de cada um", igual(await textos("[data-cerebro] strong"), ["Pessoal", "Ateliê", "Loja"]) && igual(contas, ["2 notas, 2 habilidades", "2 notas, 0 habilidades", "1 nota, 1 habilidade"]), contas.join(" | "));
  await espera(400);
  await foto("1-cerebros");

  await clicar("Abrir uma sessão: Pessoal");
  await ate("a sessão no Pessoal", () => ha("[data-regiao=cabeca-da-sessao]"));
  await ate("a CLI de pé", () => ver("argumentos.txt") !== null);
  passa("um toque abre a sessão no cérebro, sem pedido nenhum", (await sessoes()) === 1 && pedido() === null);

  const daLista = await js(`const l = document.querySelector(".cn-lista .linha-da-sessao"); const c = l.parentElement.getBoundingClientRect(); return [l.getBoundingClientRect().height, c.height];`);
  passa("com o item a mais no menu, a sessão aberta aparece inteira na janela padrão", daLista[1] >= daLista[0], daLista.join(" em "));
  await clicar("Cérebros e habilidades", ".cn-menu");
  await ate("os cérebros de novo", () => ha("[data-cerebro]"));
  await clicar("Aba Habilidades");
  await ate("as habilidades", () => ha("[data-habilidade]"));
  passa("a sem cabeçalho aparece como está, com as outras", igual(await textos("[data-grupo=Pessoal] strong"), ["anotada às pressas", "conferir-moldura"]), (await textos("[data-grupo=Pessoal] [data-regiao=estado-da-habilidade]")).join(" | "));
  await espera(400);
  await foto("2-habilidades");
  await clicar("Ver: conferir-moldura");
  await espera(300);
  await foto("3-ver");
  passa("a folha de ver cabe na janela", await cabe());
  await clicar("Fechar");

  // O coração: instalar e usar na sessão que já estava aberta.
  const NOVA = skill("Brain", "briefing-do-dia");
  await clicar("Instalar: briefing-do-dia");
  await destino("livre");
  const dito = (await textos("[data-destino]"))[0];
  passa("a folha diz o arquivo que vai nascer, e ele ainda não existe", dito === `Vai nascer o arquivo ~/${NOVA}` && ver(NOVA) === null, dito);
  const texto = (await textos("[role=dialog] .cn-hb-texto"))[0];
  await espera(300);
  await foto("4-instalar");
  await clicar("Instalar", "[role=dialog]");
  await ate("o arquivo no disco", () => ver(NOVA));
  passa("nasce só esse arquivo, igual ao que a tela mostrou", igual(disco(), Object.fromEntries(Object.entries({ ...comeco, [NOVA]: texto }).sort(([a], [b]) => Object.keys(disco()).indexOf(a) - Object.keys(disco()).indexOf(b)))));
  passa("instalar não manda nada à IA", pedido() === null);
  await clicar("Usar: briefing-do-dia");
  await ate("o pedido na folha", async () => (await textos("[data-pedido]"))[0]);
  await escrever("O que mais dizer", "Só o que é de hoje.");
  const PEDIDO = "Use a habilidade briefing-do-dia (.agents/skills/briefing-do-dia/SKILL.md). Só o que é de hoje.";
  await ate("o pedido com o que ela disse", async () => (await textos("[data-pedido]"))[0] === PEDIDO);
  await espera(300);
  await foto("5-usar");
  passa("a folha de usar cabe na janela, e nada saiu antes do toque", (await cabe()) && pedido() === null);
  await clicar("Mandar o pedido");
  await ate("o pedido na CLI", pedido);
  passa("a habilidade instalada agora é pedida na sessão que já estava aberta", pedido() === PEDIDO && (await sessoes()) === 1, pedido());
  passa("o caminho do pedido existe na pasta da sessão", ver(`Brain/${/\((.+)\)/.exec(pedido())[1]}`) === texto);
  await ate("o recado", async () => (await recado()).includes("recebeu o pedido"));
  await espera(300);
  await foto("6-na-sessao");

  // Do Pessoal para um espaço, com o sim.
  await clicar("Cérebros e habilidades", ".cn-menu");
  await ate("a página", () => ha("[data-pagina=cerebros]"));
  await clicar("Aba Habilidades");
  await clicar("Instalar: conferir-moldura", "[data-grupo=Pessoal]");
  await destino("livre");
  passa("do Pessoal para um espaço, sem o sim não há o que apertar", await parado("Instalar"), (await textos(".cn-hb-sim"))[0]);
  await espera(300);
  await foto("7-o-sim");
  await marcarOSim();
  const antesDoEspaco = disco();
  await clicar("Instalar", "[role=dialog]");
  const NO_ATELIE = skill(ATELIE, "conferir-moldura");
  await ate("o arquivo no espaço", () => ver(NO_ATELIE));
  passa("com o sim, vai só o SKILL.md", ver(NO_ATELIE) === MOLDURA && Object.keys(disco()).length === Object.keys(antesDoEspaco).length + 1);
  await clicar("Desfazer");
  await ate("o arquivo sair", () => ver(NO_ATELIE) === null);
  passa("Desfazer tira, e o resto fica como estava", igual(disco(), antesDoEspaco), await recado());

  await clicar("Instalar: conferir-moldura", "[data-grupo=Pessoal]");
  await destino("livre");
  await escrever("Em qual cérebro", await js(`return [...document.querySelectorAll("[role=dialog] option")].find((o) => o.textContent === "Loja").value;`), "change");
  await destino("diferente");
  await marcarOSim();
  passa("com outra de mesmo nome, mostra a diferença e não deixa instalar", (await parado("Instalar")) && (await textos("[data-onde=la]"))[0] === "- 2. Comparar com a tabela nova da loja.", (await textos("[data-onde=aqui]"))[0]);
  await espera(300);
  await foto("8-a-diferenca");
  await clicar("Cancelar", "[role=dialog]");

  await clicar("Instalar: briefing-de-vendas");
  await destino("livre");
  await clicar("Instalar", "[role=dialog]");
  const VENDAS = skill("Brain", "briefing-de-vendas");
  await ate("a de vendas", () => ver(VENDAS));
  por(VENDAS, "o que eu mudei\n");
  await clicar("Desfazer");
  await ate("o recado do que mudou", async () => (await recado()).includes("mudou depois de instalada"));
  passa("a que mudou depois de instalada não sai no Desfazer", ver(VENDAS) === "o que eu mudei\n", await recado());
  await http("POST", `/session/${s}/window/rect`, { width: 1024, height: 728 });
  await ate("a janela estreita", () => js(`return innerWidth <= 1024;`));
  await espera(300);
  await foto("9-estreita");
  passa("na janela estreita os três botões cabem na linha", await js(`const m = document.querySelector(".cn-miolo").getBoundingClientRect().right; return [...document.querySelectorAll(".cn-hb-linha button")].every((b) => b.getBoundingClientRect().right <= m + 0.5 && b.scrollWidth <= b.clientWidth);`));
  passa("os dois espaços terminam como começaram", igual(Object.entries(disco()).filter(([c]) => c.startsWith("Espaços")), Object.entries(comeco).filter(([c]) => c.startsWith("Espaços"))));
  passa("nada além de leitura saiu para a API", [...metodos].join() === "GET", [...metodos].join());
  await http("DELETE", `/session/${s}`);
} catch (e) {
  passa("a prova correu até o fim", false, e.message);
  await foto("falha").catch(() => {});
} finally {
  driver.kill();
  servidor.closeAllConnections();
  servidor.close();
  rmSync(casa, { recursive: true, force: true });
}
console.log(`${resultados.filter(Boolean).length} de ${resultados.length}`);
process.exit(resultados.every(Boolean) ? 0 : 1);
