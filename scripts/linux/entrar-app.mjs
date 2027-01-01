// A prova de entrar com a conta no app de verdade, no Linux: o binário aberto pelo
// WebKitWebDriver numa casa temporária, contra um servidor falso neste computador.
// O endereço vem do `~/.config/novasce/tenancy.json` da casa temporária; a chave
// vai para o chaveiro que estiver aberto ou, sem ele, para a reserva 0600.
// Precisa do mesmo que o `p3-app.mjs`. Num computador em uso, rode dentro de um
// `dbus-run-session`, para não encostar no chaveiro da pessoa.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/entrar-app.mjs <pasta das fotos>
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "entrar-fotos"));
const PORTA = Number(process.env.PORTA ?? 4456);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
const SENHA = "senha-inventada-na-prova";
mkdirSync(fotos, { recursive: true });

const noChaveiro = () => spawnSync("secret-tool", ["lookup", "service", "novasce", "account", "tenancy-sessao"], { encoding: "utf8" }).stdout?.trim() || null;
if (noChaveiro()) {
  console.error("Há uma conta de verdade no chaveiro desta sessão, e a prova a apagaria. Rode dentro de um dbus-run-session.");
  process.exit(2);
}

// O servidor falso: as três rotas da conta. `modo` muda o que ele responde.
let modo = "normal";
const recebidos = [];
const parte = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const chave = `${parte({ alg: "none" })}.${parte({ sub: "p-lia", exp: Math.floor(Date.now() / 1000) + 3600 })}.prova`;
const linhas = [{ id: "l-1", slug: "ATELIE", kind: "CASA", nome: "Ateliê", markKey: "atelie", papel: "ADMIN" }, { id: "l-2", slug: "LOJA", kind: "LINHA", nome: "Loja", markKey: "loja", papel: "SOCIO" }];
const servidor = createServer(async (q, r) => {
  let corpo = "";
  for await (const c of q) corpo += c;
  recebidos.push({ rota: `${q.method} ${q.url}`, cabecalhos: q.headers, corpo });
  const dizer = (status, o) => r.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(o));
  if (q.url === "/api/v1/auth/login") return JSON.parse(corpo).password === SENHA ? dizer(200, { data: { token: chave } }) : dizer(401, { message: "Unauthorized" });
  if (modo === "vencida" || q.headers.authorization !== `Bearer ${chave}`) return dizer(401, { message: "Unauthorized" });
  if (q.url === "/api/v1/auth/me") return dizer(200, { data: { id: "p-lia", name: "Lia Pereira", email: "lia@exemplo.invalid", role: "ADMIN", casaAccess: true, linhas } });
  if (q.url === "/api/v1/lines/minhas") return dizer(200, { data: linhas });
  return dizer(404, { message: "Not Found" });
});
const portaDoServidor = await new Promise((pronto) => servidor.listen(0, "127.0.0.1", () => pronto(servidor.address().port)));
mkdirSync(join(casa, ".config/novasce"), { recursive: true });
writeFileSync(join(casa, ".config/novasce/tenancy.json"), JSON.stringify({ api: `http://127.0.0.1:${portaDoServidor}/api/v1` }));

const env = { ...process.env, HOME: casa, XDG_DATA_HOME: join(casa, ".local/share"), SHELL: "/bin/bash", WEBKIT_DISABLE_DMABUF_RENDERER: "1", LIBGL_ALWAYS_SOFTWARE: "1", NO_AT_BRIDGE: "1", TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" };
delete env.TENANCY_API;
let saidaDoApp = "";
const driver = spawn("WebKitWebDriver", [`--port=${PORTA}`], { env, stdio: ["ignore", "pipe", "pipe"] });
for (const f of [driver.stdout, driver.stderr]) f.on("data", (d) => (saidaDoApp += d));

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
const texto = () => js(`return document.body.innerText;`);
const tem = (t) => ate(t, async () => (await texto()).includes(t));
const clicar = (rotulo, onde = "body") =>
  ate(`o botão ${rotulo}`, () => js(`const b = [...document.querySelectorAll(arguments[1] + " button")].find((x) => x.textContent.trim() === arguments[0]); if (b) b.click(); return !!b;`, rotulo, onde));
const foto = async (nome) => writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64"));
async function digitar(campo, valor) {
  const e = await http("POST", `/session/${s}/element`, { using: "css selector", value: `input[name=${campo}]` });
  const id = Object.values(e)[0];
  await http("POST", `/session/${s}/element/${id}/clear`, {});
  await http("POST", `/session/${s}/element/${id}/value`, { text: valor });
}
/** Quem entra cai no Agora; o que a conta alcança fica um clique depois, no nome da pessoa. */
async function verAConta() {
  await ate("o Agora", () => js(`return !!document.querySelector("[data-pagina=agora]");`));
  await clicar("Lia Pereira");
  await tem("O que você alcança");
}
async function abrirApp() {
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: join(raiz, "target/debug/novasce-tenancy"), args: [] } } } })).sessionId;
  await ate("a janela", () => js(`return !!document.querySelector(".janela, .estado-da-tela");`));
}
const fecharApp = () => http("DELETE", `/session/${s}`);
const reserva = join(casa, ".local/state/novasce/tenancy-sessao");
const guardada = () => noChaveiro() ?? (existsSync(reserva) ? readFileSync(reserva, "utf8") : null);
/** Todo arquivo da casa em que o texto aparece, menos a reserva do cofre. */
function achar(textoProcurado, pasta = casa) {
  return readdirSync(pasta, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .filter((p) => p !== reserva && readFileSync(p).includes(textoProcurado));
}
const argumentosDeTodos = () =>
  readdirSync("/proc").filter((p) => /^\d+$/.test(p)).map((p) => {
    try {
      return readFileSync(`/proc/${p}/cmdline`, "utf8");
    } catch {
      return "";
    }
  }).join("\n");

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  await abrirApp();
  await tem("A mesma conta do Tenancy web.");
  passa("sem chave guardada abre na tela de entrar, com o endereço do arquivo de configuração", true);
  await foto("1-entrar");

  await digitar("email", "lia@exemplo.invalid");
  await digitar("senha", "senha-errada-na-prova");
  await clicar("Entrar", "form");
  await tem("E-mail ou senha incorretos.");
  passa("senha errada: a frase, e nada no cofre", guardada() === null);
  await foto("2-senha-errada");

  await digitar("senha", SENHA);
  // Os argumentos de todos os processos, olhados enquanto o cofre grava.
  let argumentos = "";
  const olhando = setInterval(() => (argumentos += argumentosDeTodos()), 5);
  await clicar("Entrar", "form");
  await ate("a chave no cofre", () => guardada() === chave);
  clearInterval(olhando);
  await verAConta();
  await tem("Sócio (só leitura)");
  passa("entrou: abre no Agora, o nome e as linhas na página da conta, a chave no cofre", true, noChaveiro() ? "no chaveiro" : `na reserva ${(statSync(reserva).mode & 0o777).toString(8)}`);
  passa("a senha e a chave não passaram por argumento de processo", argumentos.length > 0 && !argumentos.includes(SENHA) && !argumentos.includes(chave));
  await foto("3-dentro");
  const login = recebidos.find((p) => p.rota === "POST /api/v1/auth/login");
  passa("o login foi sem Authorization, e o /auth/me com Bearer e sem X-Linha", !login.cabecalhos.authorization && recebidos.some((p) => p.rota === "GET /api/v1/auth/me" && p.cabecalhos.authorization === `Bearer ${chave}` && !("x-linha" in p.cabecalhos)));
  passa("o app se apresenta com nome e versão", /^novasce-tenancy-instalavel\/\d/.test(login.cabecalhos["user-agent"]), login.cabecalhos["user-agent"]);

  await fecharApp();
  const antes = recebidos.length;
  await abrirApp();
  await tem("Lia Pereira");
  passa("fechou e abriu: entra sem digitar", !recebidos.slice(antes).some((p) => p.rota.includes("login")));

  modo = "vencida";
  await clicar("Lia Pereira");
  await tem("Sua sessão venceu. Entre de novo.");
  await ate("a chave sair do cofre", () => guardada() === null);
  await clicar("Agora não");
  await tem("Sua sessão do Tenancy venceu.");
  passa("401 vence a sessão: a faixa no pé e a chave fora do cofre", true);
  await foto("4-vencida");

  modo = "normal";
  await clicar("Entrar de novo");
  await digitar("senha", SENHA);
  await clicar("Entrar", "form");
  await verAConta();
  servidor.closeAllConnections();
  await new Promise((r) => servidor.close(r));
  await clicar("Atualizar");
  await tem("Sem resposta do Tenancy.");
  passa("servidor fora do ar: avisa e não desloga", (await texto()).includes("Lia Pereira"));
  await foto("5-sem-rede");
  await clicar("Sair da conta");
  await ate("a chave sair do cofre", () => guardada() === null);
  passa("sair apaga a chave do cofre", true);

  const vazou = [...achar(SENHA), ...achar(chave), ...achar("senha-errada-na-prova")];
  passa("a senha e a chave não ficaram em arquivo nenhum da casa", vazou.length === 0, vazou.join(", "));
  passa("nem no que o app escreveu na saída", !saidaDoApp.includes(SENHA) && !saidaDoApp.includes(chave));
  await fecharApp();
} catch (e) {
  passa(`parou: ${e.message}`, false);
  await foto("falha").catch(() => {});
} finally {
  driver.kill();
  servidor.close();
  rmSync(casa, { recursive: true, force: true });
}
console.log(`${resultados.filter(Boolean).length} de ${resultados.length}`);
process.exit(resultados.every(Boolean) ? 0 : 1);
