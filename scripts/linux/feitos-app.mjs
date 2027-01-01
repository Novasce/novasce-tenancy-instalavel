// A prova de O que a IA fez e das Rotinas no app de verdade, no Linux: o git de verdade numa
// casa temporária, a CLI de mentira e um servidor falso neste computador. Confere no disco
// que o Desfazer só volta o que ninguém mexeu, e que nenhuma rotina roda sem a pessoa ligar.
// Precisa do mesmo que o `p3-app.mjs`; num computador em uso, dentro de um `dbus-run-session`.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/feitos-app.mjs <pasta das fotos>
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "feitos-fotos"));
const PORTA = Number(process.env.PORTA ?? 4459);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
const repo = join(casa, "Brain/repos/atelie");
mkdirSync(fotos, { recursive: true });
mkdirSync(repo, { recursive: true });
mkdirSync(join(casa, ".local/bin"), { recursive: true });
writeFileSync(join(casa, ".profile"), 'PATH="$HOME/.local/bin:$PATH"\nPS1="lia$ "\n');
symlinkSync(join(raiz, "scripts/linux/cli-de-mentira.mjs"), join(casa, ".local/bin/claude"));

const git = (...a) => execFileSync("git", a, { cwd: repo, encoding: "utf8", env: { ...process.env, HOME: casa, GIT_AUTHOR_NAME: "Lia", GIT_AUTHOR_EMAIL: "lia@exemplo.invalid", GIT_COMMITTER_NAME: "Lia", GIT_COMMITTER_EMAIL: "lia@exemplo.invalid" } });
const por = (nome, texto) => writeFileSync(join(repo, nome), texto);
const ver = (nome) => (existsSync(join(repo, nome)) ? readFileSync(join(repo, nome), "utf8") : null);
const fechar = (titulo, assina) => {
  git("add", "-A");
  git("commit", "-q", "-m", titulo, ...(assina ? ["-m", `Co-Authored-By: ${assina}`] : []));
};
const CLAUDE = "Claude <noreply@anthropic.com>";
git("init", "-q", "-b", "main");
por("Capa.md", "Cor: areia\n");
por("Miolo.md", "40 folhas\n");
fechar("Começo");
por("Capa.md", "Cor: verde\n");
por("Miolo.md", "48 folhas\n");
fechar("Troca a cor da capa do caderno", CLAUDE);
por("Materiais.md", "- linho\n- cola\n");
fechar("Escreve a lista de materiais", "Codex <noreply@openai.com>");
por("Miolo.md", "52 folhas\n");
fechar("Acerto da Lia");
git("switch", "-q", "-c", "sessao-1-2026-12-30");
por("Contato.md", "Contato\n");
fechar("Prepara a página de contato", CLAUDE);
git("switch", "-q", "main");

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
const frases = () => js(`return [...document.querySelectorAll(".cara h1 .uma-linha")].map((x) => x.textContent);`);
const linhasDaTela = () => js(`return Object.fromEntries([...document.querySelectorAll("[data-feito]")].map((l) => [l.dataset.feito, l.dataset.acao ?? ""]));`);
const escrever = (rotulo, valor) =>
  js(`const c = document.querySelector('[aria-label="' + arguments[0] + '"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(c, arguments[1]); c.dispatchEvent(new Event("input", { bubbles: true }));`, rotulo, valor);
const estadoDaRotina = () => js(`return document.querySelector("[data-regiao=estado-da-rotina]")?.textContent ?? "";`);
const sessoes = () => js(`return document.querySelectorAll("[data-sessao]").length;`);
const pedido = () => (existsSync(join(casa, "pedido.txt")) ? readFileSync(join(casa, "pedido.txt"), "utf8") : null);

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  await abrirApp();
  await ate("a tela de entrar", () => ha("input[name=email]"));
  await digitar("email", "lia@exemplo.invalid");
  await digitar("senha", "senha-inventada-na-prova");
  await clicar("Entrar", "form");
  await clicar("Ajustes");
  await clicar("Modo avançado");
  passa("com a cara de hoje, as duas páginas não existem", !(await js(`return [...document.querySelectorAll("button")].some((b) => ["O que a IA fez", "Rotinas"].includes(b.textContent.trim()));`)));
  await clicar("Cara nova");
  await ate("a janela nova", () => ha(".cn-menu"));

  await clicar("O que a IA fez", ".cn-menu");
  await ate("o registro", () => ha("[data-feito]"));
  const CAPA = "Troca a cor da capa do caderno";
  const lidas = await linhasDaTela();
  passa("só entra o que a IA assinou, e a branch solta não tem Desfazer", JSON.stringify(Object.entries(lidas).sort()) === JSON.stringify([["Escreve a lista de materiais", "desfazer"], ["Prepara a página de contato", ""], [CAPA, "desfazer"]].sort()), JSON.stringify(lidas));
  passa("as duas frases do alto", (await frases()).join(" ") === "Três coisas feitas hoje. Duas voltam com um clique.", (await frases()).join(" "));
  await espera(400);
  await foto("1-registro");
  const cabeca = git("rev-parse", "HEAD");
  await clicar(`Desfazer: ${CAPA}`);
  await ate("o Refazer", async () => (await linhasDaTela())[CAPA] === "refazer");
  passa("desfazer volta a capa e não toca no que a pessoa mexeu", ver("Capa.md") === "Cor: areia\n" && ver("Miolo.md") === "52 folhas\n", `${ver("Capa.md")}${ver("Miolo.md")}`.replaceAll("\n", " "));
  passa("a história do git não muda", git("rev-parse", "HEAD") === cabeca);
  await espera(300);
  await foto("2-desfeito");
  await clicar(`Refazer: ${CAPA}`);
  await ate("o Desfazer de volta", async () => (await linhasDaTela())[CAPA] === "desfazer");
  passa("refazer devolve", ver("Capa.md") === "Cor: verde\n" && ver("Miolo.md") === "52 folhas\n");
  por("Materiais.md", "- linho\n- cola\n- e a fita que eu pus\n");
  await clicar("Desfazer: Escreve a lista de materiais");
  await ate("a linha sem botão", async () => (await linhasDaTela())["Escreve a lista de materiais"] === "");
  passa("a pessoa gravou depois da leitura: o clique não toca no arquivo", ver("Materiais.md") === "- linho\n- cola\n- e a fita que eu pus\n");

  await clicar("Entendi");
  await clicar("Aba Por juntar");
  await ate("a branch por juntar", () => ha("[data-branch]"));
  await clicar("Juntar sessao-1-2026-12-30 sem revisão");
  passa("juntar pede o segundo clique", git("rev-parse", "main") === cabeca && (await ha("[aria-label='Confirmar e juntar sessao-1-2026-12-30']")));
  await espera(400);
  await foto("3-por-juntar");
  await clicar("Cancelar", ".cn-pg");
  await clicar("Aba Horas e contas");
  await ate("as horas", () => ha("[data-regiao=relatorio-contas]"));
  await espera(500);
  await foto("4-horas");

  await clicar("Rotinas", ".cn-menu");
  await ate("a página das rotinas", () => ha("[data-pagina=rotinas]"));
  await escrever("A rotina numa frase", "Todo dia às 23h59, diz quem ficou sem resposta");
  await clicar("Fazer o rascunho");
  await ate("o rascunho", () => ha("[data-rotina]"));
  const NOME = await js(`return document.querySelector("[data-rotina]").dataset.rotina;`);
  passa("a frase vira rascunho desligado", !(await ha("[data-ligada]")) && (await estadoDaRotina()) === "Desligada. Ainda não rodou.", await estadoDaRotina());
  // A hora marcada é este minuto.
  const porNaHora = async () => {
    const d = new Date();
    await clicar(`Editar: ${NOME}`);
    await escrever("A que horas", `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
    await clicar("Guardar");
  };
  await clicar(`Editar: ${NOME}`);
  await espera(300);
  await foto("5-rotina-a-folha");
  passa("a folha cabe inteira na janela", await js(`const r = document.querySelector("[role=dialog]").getBoundingClientRect(); return r.top >= 20 && r.bottom <= innerHeight - 20;`));
  await clicar("Cancelar");
  await porNaHora();
  // O mesmo aviso do relógio do app, sem esperar os 20 segundos dele.
  for (let i = 0; i < 3; i++) (await js(`window.dispatchEvent(new Event("tenancy:rotinas"));`), await espera(500));
  passa("desligada, a hora passa e nada roda", (await sessoes()) === 0 && pedido() === null);
  await clicar(`Testar agora: ${NOME}`);
  await ate("a sessão do teste", () => ha("[data-regiao=cabeca-da-sessao]"));
  await ate("o pedido na CLI", pedido);
  passa("Testar agora abre a sessão à vista e entrega o pedido", pedido() === "Diz quem ficou sem resposta" && (await sessoes()) === 1, pedido());
  await clicar("Rotinas", ".cn-menu");
  passa("e a rotina continua desligada", !(await ha("[data-ligada]")));
  await clicar(`Ligar: ${NOME}`);
  await ate("ligada", () => ha("[data-ligada]"));
  await espera(300);
  await foto("6-rotina-ligada");
  await http("DELETE", `/session/${s}`);
  rmSync(join(casa, "pedido.txt"));

  await abrirApp();
  await clicar("Rotinas", ".cn-menu");
  await ate("a rotina guardada", () => ha("[data-ligada]"));
  passa("fechou e abriu: a rotina segue ligada", true);
  // De 10 a 70 segundos à frente, no relógio de verdade: a hora só vale se vier depois de ligar.
  const d = new Date(Date.now() + 70_000);
  await clicar(`Editar: ${NOME}`);
  await escrever("A que horas", `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
  await clicar("Guardar");
  const antes = await sessoes();
  await ate("a rotina na hora", async () => (await sessoes()) > antes, 100_000);
  await ate("o pedido da rotina", pedido);
  passa("ligada, ela roda sozinha na hora, e o pedido entra na CLI", pedido() === "Diz quem ficou sem resposta" && new Date() >= new Date(d.setSeconds(0, 0)));
  passa("a pessoa continua na página em que estava", await ha("[data-pagina=rotinas]"));
  await ate("o que aconteceu, na linha", async () => (await estadoDaRotina()).includes("o Claude recebeu o pedido"));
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
