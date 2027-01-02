// A prova dos Agentes guardados no app de verdade, no Linux: uma casa temporária com dois
// clientes inventados. O agente do primeiro está cheio de dado dele (nome, e-mail, telefone, valor,
// documento, site, arquivo); ele é levado ao segundo pela tela, e depois cada um desses dados se
// procura em TUDO o que nasceu lá, no disco e na lista das rotinas. Confere também que nenhuma
// rotina nasceu ligada, que nada rodou, que a origem não mudou e que Desfazer tira só o que nasceu.
// Precisa do mesmo que o `p3-app.mjs`; num computador em uso, dentro de um `dbus-run-session`.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/agentes-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "agentes-fotos"));
const PORTA = Number(process.env.PORTA ?? 4481);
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
const NORTE = "Espaços/Oficina do Norte";
const LOJA = "Espaços/Loja Jatobá";
const TEXTO = `---
name: resumo-de-segunda
description: Lê as visitas da semana da Oficina do Norte e escreve o resumo para o cliente.
---
# Resumo de segunda

1. Ler a nota Visitas de março.md e a tabela.csv que está ao lado.
2. Separar o que passou de R$ 1.250,00 e o que é do contrato 00.111.222/0001-33.
3. Escrever o resumo num tom leve, sem prometer data, e mostrar antes de mandar.
4. Mandar para Marina Prado (marina@exemplo.invalid, 79 90000-0000) e guardar em ~/Resumos/março.
5. Pôr o mesmo texto em www.oficinadonorte.invalid.
`;
/** Cada dado do primeiro cliente, como se procura depois: sem acento e em minúscula. */
const DADOS = ["oficina", "norte", "visitas de marco", "tabela", "1.250", "00.111.222", "0001-33", "marina", "prado", "exemplo.invalid", "90000", "resumos/", "www.", "segredo do cofre"];
const dobrar = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const AGENTE = skill(NORTE, "resumo-de-segunda");
const LEVADO = skill(LOJA, "resumo-de-segunda");
por("Brain/CLAUDE.md", "# Regras\n");
por(AGENTE, TEXTO);
por(`${NORTE}/.agents/skills/resumo-de-segunda/tabela.csv`, "Marina Prado,1250\n");
por(`${NORTE}/Visitas de março.md`, "- segredo do cofre\n");
por(`${NORTE}/Clientes/Marina Prado.md`, "- 79 90000-0000\n");
por(`${LOJA}/Preços.md`, "- caderno: 40\n");
/** Tudo o que há nos três cérebros. */
const disco = () => Object.fromEntries(["Brain", NORTE, LOJA].flatMap((c) => readdirSync(join(casa, c), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(casa.length + 1)).sort().map((c) => [c, ver(c)])));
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
const pedido = () => ver("pedido.txt");
const recado = () => js(`return document.querySelector("[data-regiao=recado]")?.textContent ?? "";`);
const cabe = () => js(`const r = document.querySelector("[role=dialog]").getBoundingClientRect(); return r.top >= 20 && r.bottom <= innerHeight - 20;`);
const parado = (rotulo) => js(`return [...document.querySelectorAll("[role=dialog] button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent).trim() === arguments[0]).disabled;`, rotulo);
const marcarOSim = () => js(`document.querySelector(".cn-hb-sim input").click();`);
const rotinas = async () => JSON.parse((await js(`return localStorage.getItem("tenancy.rotinas");`)) ?? "[]");
const livre = () => ate("o lugar livre", () => ha("[data-olhou][data-destino-do-agente=livre]"));
const LEVAR = "Criar para este cliente";
const ABRIR = "Usar em outro cliente: resumo-de-segunda, Oficina do Norte";
async function irAosAgentes() {
  await clicar("Cérebros e habilidades", ".cn-menu");
  await ate("a página", () => ha("[data-cerebro]"));
  await clicar("Aba Habilidades");
  await ate("os agentes", () => ha("[data-agente]"));
}
async function abrirAFolha() {
  await clicar(ABRIR);
  await ate("a folha", () => ha("[role=dialog]"));
  await escrever("Para qual cliente", join(casa, LOJA), "change");
  await livre();
}
const marcados = () => js(`return Number(document.querySelector("[data-marcados]").dataset.marcados);`);
/** O que a pessoa põe no lugar de cada um; o que não está aqui, ela tira. */
const NO_LUGAR = { "Oficina do Norte": "casa", "Visitas de março.md": "da semana", "tabela.csv": "lista", "R$ 1.250,00": "o valor combinado", "00.111.222/0001-33": "em vigor", "Marina Prado": "quem cuida da conta", "~/Resumos/março": "uma pasta de resumos", "www.oficinadonorte.invalid": "o site" };
/** Resolve um por um, trocando e tirando; antes de cada um, o botão e o sim têm de estar parados. */
async function resolverTudo() {
  let n = 0;
  let sempreParado = true;
  for (; n < 60 && (await ha("[data-achado]")); n++) {
    sempreParado &&= (await parado(LEVAR)) && (await js(`return document.querySelector(".cn-hb-sim input").disabled;`));
    const antes = await marcados();
    const por = NO_LUGAR[(await textos("[data-achado] mark"))[0]];
    if (!por) await js(`document.querySelector("[data-achado] button:last-of-type").click();`);
    else {
      await js(`const c = document.querySelector("[data-achado] input"); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(c), "value").set.call(c, arguments[0]); c.dispatchEvent(new Event("input", { bubbles: true }));`, por);
      await ate("o Trocar aceso", () => js(`const b = document.querySelector("[data-achado] button"); if (!b.disabled) b.click(); return !b.disabled || Number(document.querySelector("[data-marcados]").dataset.marcados) < arguments[0];`, antes));
    }
    await ate("um a menos", async () => (await marcados()) < antes);
  }
  return { n, sempreParado };
}

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  await abrirApp();
  await ate("a tela de entrar", () => ha("input[name=email]"));
  await digitar("email", "lia@exemplo.invalid");
  await digitar("senha", "senha-inventada-na-prova");
  await clicar("Entrar", "form");
  await clicar("Ajustes");
  await clicar("Modo avançado");
  await clicar("Cara nova");
  await ate("a janela nova", () => ha(".cn-menu"));
  const comeco = disco();

  // Uma sessão aberta no primeiro: a pasta dele passa a estar entre as que a rotina oferece.
  await clicar("Cérebros e habilidades", ".cn-menu");
  await clicar("Abrir uma sessão: Oficina do Norte");
  await ate("a sessão no primeiro", () => ha("[data-regiao=cabeca-da-sessao]"));
  await ate("a CLI de pé", () => ver("argumentos.txt") !== null);

  // A rotina do primeiro cliente nasce pela tela, e a pessoa a liga.
  await clicar("Rotinas", ".cn-menu");
  await ate("as rotinas", () => ha("[data-pagina=rotinas]"));
  await escrever("A rotina numa frase", "Toda segunda às 8h, use a habilidade resumo-de-segunda e manda para Marina Prado");
  await clicar("Fazer o rascunho");
  await ate("o rascunho", () => ha("[data-rotina]"));
  await js(`[...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? "").startsWith("Editar: ")).click();`);
  await ate("a folha da rotina", () => ha("[role=dialog]"));
  await ate("a pasta do primeiro na lista", () => js(`return [...document.querySelectorAll("[aria-label='A pasta'] option")].some((o) => o.value === arguments[0]);`, join(casa, NORTE)));
  await escrever("A pasta", join(casa, NORTE), "change");
  await clicar("Guardar", "[role=dialog]");
  await ate("a pasta guardada", async () => (await rotinas())[0]?.pasta === join(casa, NORTE));
  await ate("a folha fechar", async () => !(await ha("[role=dialog]")));
  await js(`document.querySelector("[data-rotina] [role=switch]").click();`);
  await ate("a rotina ligada", async () => (await rotinas())[0].ligada === true);
  const daOrigem = (await rotinas())[0];

  const sessoesAntes = await js(`return document.querySelectorAll("[data-sessao]").length;`);
  await irAosAgentes();
  passa("o agente diz o que faz, onde nasceu e quando roda", igual(await textos("[data-agente] .cn-pg-fraco"), ["Nasceu em Oficina do Norte. Toda segunda, às 8h."]), (await textos("[data-agente] .uma-linha")).join(" | "));
  await js(`document.querySelector("[data-agentes]").scrollIntoView({ block: "end" });`);
  await espera(300);
  await foto("1-os-agentes");

  await abrirAFolha();
  const marcas = dobrar((await textos(".cn-ag-texto mark")).join("\n"));
  const faltou = DADOS.filter((d) => d !== "segredo do cofre" && !marcas.includes(d));
  passa("cada dado do primeiro cliente aparece marcado no texto", !faltou.length, faltou.join(", ") || (await textos(".cn-ag-texto mark")).join(" | "));
  passa("a folha mostra o texto inteiro", igual((await textos(".cn-ag-texto"))[0], TEXTO));
  passa("a folha cabe inteira na janela padrão, com o sim e o botão à vista", (await cabe()) && (await js(`const d = document.querySelector("[role=dialog]"); return d.scrollHeight <= d.clientHeight;`)), await js(`const d = document.querySelector("[role=dialog]"); return d.scrollHeight + " em " + d.clientHeight;`));
  await espera(300);
  await foto("2-marcado");
  const { n, sempreParado } = await resolverTudo();
  passa("com um achado de pé o botão não leva, um por um", n > 5 && sempreParado, `${n} resolvidos`);
  passa("sem nada marcado, ainda falta o sim", await parado(LEVAR));
  passa("até aqui nada se gravou", igual(disco(), comeco) && (await rotinas()).length === 1);
  await livre();
  await marcarOSim();
  await ate("o botão aceso", async () => !(await parado(LEVAR)));
  await espera(300);
  await foto("3-pronto");
  const mostrado = (await textos(".cn-ag-texto"))[0];
  await clicar(LEVAR, "[role=dialog]");
  await ate("o agente no segundo", () => ver(LEVADO));
  await ate("o recado", async () => (await recado()).includes("já existe em Loja Jatobá"));
  passa("o recado diz que começa vazio, e espera a pessoa ligar", (await recado()).includes("Começa vazio, e espera você ligar."), await recado());
  await espera(300);
  await foto("4-criado");

  // A prova que importa: tudo o que nasceu no segundo, no disco e na lista das rotinas.
  const depois = disco();
  const nasceu = Object.entries(depois).filter(([c]) => !Object.hasOwn(comeco, c));
  const novas = (await rotinas()).filter((r) => r.id !== daOrigem.id);
  const tudo = dobrar(JSON.stringify([nasceu, novas]).replaceAll(dobrar(casa), "").replaceAll(casa, ""));
  const achou = DADOS.filter((d) => tudo.includes(dobrar(d)));
  passa("nem uma palavra do primeiro em tudo o que nasceu no segundo", !achou.length && nasceu.length === 1 && novas.length === 1, achou.join(", ") || `${nasceu.length} arquivo e ${novas.length} rotina, ${DADOS.length} dados procurados`);
  passa("o que nasceu é o que a tela mostrou", nasceu[0][0] === LEVADO && nasceu[0][1] === mostrado);
  passa("a procura acha esses dados no que ficou no primeiro", DADOS.every((d) => dobrar(JSON.stringify([Object.entries(comeco), daOrigem])).includes(dobrar(d))));
  passa("nenhuma rotina nasceu ligada, nem com história", novas.every((r) => r.ligada === false && r.desde === null && r.atendida === null && r.ultima === null), JSON.stringify(novas[0]).replaceAll(casa, "~"));
  passa("o dia e a hora foram juntos", igual([novas[0].dias, novas[0].hora], [[1], "08:00"]));
  passa("o de origem não mudou em nada", igual(Object.entries(depois).filter(([c]) => c.startsWith(NORTE)), Object.entries(comeco).filter(([c]) => c.startsWith(NORTE))) && igual((await rotinas()).find((r) => r.id === daOrigem.id), daOrigem));
  await js(`window.dispatchEvent(new Event("tenancy:rotinas"));`);
  await espera(500);
  passa("nada rodou: nenhuma sessão a mais, nenhum pedido à IA", (await js(`return document.querySelectorAll("[data-sessao]").length;`)) === sessoesAntes && pedido() === null);

  await clicar("Desfazer");
  await ate("o agente sair", () => ver(LEVADO) === null);
  await ate("o recado de desfeito", async () => (await recado()).includes("saiu de Loja Jatobá"));
  passa("Desfazer tira o arquivo e a rotina, e só eles", igual(disco(), comeco) && igual(await rotinas(), [daOrigem]), await recado());

  // De novo, e a pessoa liga a rotina: aí Desfazer não tira nada.
  await ate("a lista com um só", async () => (await textos("[data-agente]")).length === 1);
  await abrirAFolha();
  await resolverTudo();
  await livre();
  await marcarOSim();
  await clicar(LEVAR, "[role=dialog]");
  await ate("o agente de novo", () => ver(LEVADO));
  await clicar("Rotinas", ".cn-menu");
  await clicar("Ligar: resumo-de-segunda");
  await ate("ligada pela pessoa", async () => (await rotinas()).filter((r) => r.ligada).length === 2);
  await espera(300);
  await foto("5-nas-rotinas");
  await clicar("Desfazer");
  await ate("o recado de quem mexeu", async () => (await recado()).includes("Alguém já mexeu"));
  passa("com a rotina ligada pela pessoa, Desfazer não tira nada", ver(LEVADO) !== null && (await rotinas()).length === 2, await recado());

  // O que já existe no segundo não se grava por cima.
  await irAosAgentes();
  const naLoja = ver(LEVADO);
  await clicar(ABRIR);
  await escrever("Para qual cliente", join(casa, LOJA), "change");
  await ate("o lugar ocupado", () => ha("[data-olhou][data-destino-do-agente=diferente]"));
  await resolverTudo();
  passa("com outro de mesmo nome lá, não há o que apertar", (await parado(LEVAR)) && ver(LEVADO) === naLoja, (await textos(".cn-ag-estado"))[0]);
  await http("POST", `/session/${s}/window/rect`, { width: 1024, height: 728 });
  await ate("a janela estreita", () => js(`return innerWidth <= 1024;`));
  await espera(300);
  await foto("6-estreita");
  passa("na janela estreita a folha cabe, e nada dela passa da largura", (await cabe()) && (await js(`const d = document.querySelector("[role=dialog]"); const m = d.getBoundingClientRect().right; return [...d.querySelectorAll("*")].every((e) => e.getBoundingClientRect().right <= m + 0.5);`)));
  await clicar("Cancelar", "[role=dialog]");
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
