// A página Máquinas no app de verdade, no Linux, com CLI e servidor de mentira e casa temporária: conta as
// sessões daqui, mostra as outras máquinas da pessoa, segue inteira quando o Tenancy cai, e só lê. O servidor
// anota tudo o que chega: por causa desta página, só os dois GET da pessoa, sem corpo e sem nome de sessão.
// Mede também o menu, na janela baixa e na de fábrica, com uma sessão aberta.
// Precisa do mesmo que o `p3-app.mjs`, dentro de um `dbus-run-session`.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/maquinas-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const binario = join(raiz, "target/debug/novasce-tenancy");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "maquinas-fotos"));
const PORTA = Number(process.env.PORTA ?? 4501);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
const ATELIE = join(casa, "Espaços/Ateliê");
mkdirSync(fotos, { recursive: true });
for (const p of [join(casa, "Brain"), ATELIE, join(casa, ".local/bin"), join(casa, ".config/novasce")]) mkdirSync(p, { recursive: true });
writeFileSync(join(casa, ".profile"), `PATH="$HOME/.local/bin:$PATH"\n`);
symlinkSync(join(raiz, "scripts/linux/cli-de-mentira.mjs"), join(casa, ".local/bin/claude"));

const parte = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const chave = `${parte({ alg: "none" })}.${parte({ sub: "p-lia", exp: Math.floor(Date.now() / 1000) + 3600 })}.prova`;
const linhas = [{ id: "l-1", slug: "ATELIE", kind: "CASA", nome: "Ateliê", markKey: "atelie", papel: "ADMIN" }];
const ha = (min) => new Date(Date.now() - min * 60_000).toISOString();
const maquina = (id, name, lastSignalAt, status = "ATIVA") => ({ id, name, role: null, sistema: "LINUX", formato: "DESKTOP", papel: "PESSOAL", status, lastSignalAt });
const lista = (id, nome, vistoEm, mais) => ({ id, nome, sede: false, vistoEm, fotoVelha: false, semFotoRecente: false, sessoes: [], trabalhando: 0, paradas: 0, ...mais });
const sessao = (titulo, estado, motivo, min, restrita = false) => ({ titulo, restrita, estado, motivo, desde: ha(min), remoto: false, destaque: true });

const chegou = [];
let cortar = false;
function responder(metodo, rota) {
  if (metodo === "POST" && rota === "/auth/login") return { token: chave };
  if (metodo !== "GET") return undefined;
  return {
    "/auth/me": { id: "p-lia", name: "Lia Pereira", email: "lia@exemplo.invalid", role: "ADMIN", casaAccess: true, linhas },
    "/lines/minhas": linhas,
    "/hoje/fecho": { dia: ha(0).slice(0, 10), itens: [] },
    "/tasks": [],
    "/tasks/review/blocos": { devolvidos: [] },
    "/os/me/maquinas": [maquina("m-1", "Mesa da oficina", ha(1)), maquina("m-2", "Notebook de viagem", ha(47)), maquina("m-3", "Computador da estante", ha(2900))],
    "/os/me/esperam-voce": {
      maquinas: [
        lista("m-1", "Mesa da oficina", ha(1), { trabalhando: 2, sessoes: [sessao("Catálogo de outono", "aprovacao", "licenca", 12), sessao(null, "pergunta", "pergunta", 30, true)] }),
        lista("m-2", "Notebook de viagem", ha(47), { fotoVelha: true, sessoes: [sessao("Página de contato", "parada", "terminou", 60)] }),
        lista("m-3", "Computador da estante", ha(2900), { fotoVelha: true, semFotoRecente: true }),
      ],
      lidoEm: ha(0),
    },
  }[rota];
}
const servidor = createServer((q, r) => {
  let corpo = "";
  q.on("data", (p) => (corpo += p)).on("end", () => {
    const rota = q.url.replace("/api/v1", "");
    chegou.push({ metodo: q.method, rota, corpo, cabecalhos: JSON.stringify(q.headers) });
    if (cortar) return q.socket.destroy();
    const data = responder(q.method, rota.split("?")[0]);
    r.writeHead(data === undefined ? 404 : 200, { "content-type": "application/json" }).end(JSON.stringify(data === undefined ? { message: "Not Found" } : { data, message: "ok" }));
  });
});
const portaDoServidor = await new Promise((pronto) => servidor.listen(0, "127.0.0.1", () => pronto(servidor.address().port)));
writeFileSync(join(casa, ".config/novasce/tenancy.json"), JSON.stringify({ api: `http://127.0.0.1:${portaDoServidor}/api/v1`, web: `http://127.0.0.1:${portaDoServidor}` }));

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
const temNaTela = (seletor) => js(`return !!document.querySelector(arguments[0]);`, seletor);
const textos = () => js(`return document.body.innerText;`);
const clicar = (rotulo) =>
  ate(`o botão ${rotulo}`, () => js(`const b = [...document.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim() === arguments[0] && !x.disabled); if (b) b.click(); return !!b;`, rotulo));
const foto = async (nome) => writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64"));

async function abrirApp() {
  driver = spawn("WebKitWebDriver", [`--port=${PORTA}`], { env, stdio: "ignore" });
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: binario, args: [] } } } })).sessionId;
  await ate("a janela", () => temNaTela(".janela"));
}
/** Os processos desta casa: servem para contar as CLIs e para a limpeza do fim. */
const daCasa = () =>
  readdirSync("/proc").filter((p) => /^\d+$/.test(p)).flatMap((p) => {
    try {
      if (!readFileSync(`/proc/${p}/environ`, "utf8").includes(`HOME=${casa}\0`)) return [];
      return [{ pid: Number(p), exe: readlinkSync(`/proc/${p}/exe`), args: readFileSync(`/proc/${p}/cmdline`, "utf8").split("\0").filter(Boolean) }];
    } catch {
      return [];
    }
  });
const rodando = () => daCasa().filter((p) => p.args.some((a) => a.endsWith("/claude")) && !p.args.includes("--help")).map((p) => p.pid).sort().join();
const todosOsTextos = (seletor) => js(`return [...document.querySelectorAll(arguments[0])].map((x) => x.textContent);`, seletor);
async function digitar(campo, valor) {
  const id = Object.values(await http("POST", `/session/${s}/element`, { using: "css selector", value: `input[name=${campo}]` }))[0];
  await http("POST", `/session/${s}/element/${id}/value`, { text: valor });
}
async function nova(programa, pasta, nome) {
  await clicar("Nova sessão");
  await clicar("outra pasta");
  const por = (rotulo, v) => ate(`o campo ${rotulo}`, () => js(`const c = document.querySelector('input[aria-label="' + arguments[0] + '"]'); if (!c) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(c, arguments[1]); c.dispatchEvent(new Event("input", { bubbles: true })); return true;`, rotulo, v));
  await por("pasta", pasta);
  await clicar(programa);
  await por("nome", nome);
  await clicar("Abrir");
}
/** O menu numa janela: o que sobra para a lista das abertas, e se algum item sai da tela. */
async function medirMenu(width, height) {
  await http("POST", `/session/${s}/window/rect`, { width, height });
  await espera(700);
  return js(`const r = (x) => document.querySelector(x).getBoundingClientRect();
    const itens = [...document.querySelectorAll(".cn-menu .cn-item")].map((b) => b.getBoundingClientRect());
    const rolagem = document.querySelector("[data-rolagem=sessoes]");
    return { janela: innerWidth + "x" + innerHeight, item: itens[1].height, lista: Math.round(r(".cn-lista").height), linhas: Math.round(rolagem.clientHeight), passa: Math.round(Math.max(0, r(".cn-conta").bottom - innerHeight)), cortados: [...document.querySelectorAll(".cn-menu .cn-item > span:first-of-type")].filter((x) => x.scrollWidth > x.clientWidth).map((x) => x.textContent) };`);
}

try {
  await abrirApp();
  await js(`localStorage.setItem("tenancy.escolhas", JSON.stringify({ modoAvancado: true, caraNova: true }));`);
  await espera(300);
  await js(`location.reload();`);
  await espera(800);
  await ate("a janela de novo", () => temNaTela(".cn-menu"));

  // Sem conta: a parte daqui já responde.
  await nova("Claude", ATELIE, "Vitrine de verão");
  await ate("a CLI", () => rodando() !== "");
  await nova("shell", join(casa, "Brain"), "Terminal da casa");
  await espera(2500);
  const dePe = rodando();
  await clicar("Máquinas");
  await ate("a página", () => temNaTela("[data-pagina=maquinas]"));
  await espera(500);
  passa("sem conta, este computador responde inteiro", (await todosOsTextos("h1 .uma-linha")).join(" ") === "2 sessões abertas aqui. Se você sair ou desligar, as 2 param: 1 da IA e 1 de terminal." && (await todosOsTextos("[data-numero] dd")).join() === "2,0,0,2", (await todosOsTextos("h1 .uma-linha")).join(" "));
  passa("e cada sessão diz o cérebro dela", (await todosOsTextos("[data-aberta] .ponto + .cn-pg-textos .cn-pg-fraco")).join() === "Ateliê,Pessoal", (await todosOsTextos("[data-aberta]")).join(" | "));
  passa("sem conta, as outras pedem para entrar, e nada se lê", (await textos()).includes("Entre para ver as outras") && !chegou.some((c) => c.rota.startsWith("/os/")));
  await foto("1-sem-conta");

  // Com conta.
  await clicar("Entrar");
  await ate("a tela de entrar", () => temNaTela("input[name=email]"));
  await digitar("email", "lia@exemplo.invalid");
  await digitar("senha", "senha-inventada-na-prova");
  await js(`document.querySelector("form button[type=submit], form .primario").click();`);
  await ate("o Agora", () => temNaTela("[data-pagina=agora]"));
  await espera(1500);
  passa("com a página fechada, as máquinas não são lidas", !chegou.some((c) => c.rota.startsWith("/os/")));
  const antes = chegou.length;
  await clicar("Máquinas");
  await ate("as outras", () => temNaTela("[data-maquina]"));
  await espera(800);
  const noticias = await todosOsTextos(".cn-mq-noticia");
  passa("as outras chegam, e só a fresca diz agora", noticias[0] === "Deu notícia agora" && noticias.slice(1).every((n) => n.startsWith("Última notícia ") && !n.includes("agora")), noticias.join(" | "));
  passa("a lista que parou de chegar não vira nenhuma", (await todosOsTextos("[data-regiao=resumo-da-maquina]"))[2].startsWith("A lista de sessões dela parou de chegar."));
  await foto("2-com-conta");
  await js(`document.querySelector("[data-regiao=outras-maquinas]").scrollIntoView();`);
  await espera(300);
  await foto("3-as-outras");
  await clicar("Ler de novo");
  await espera(800);
  const dela = chegou.slice(antes);
  const unicas = [...new Set(dela.map((c) => `${c.metodo} ${c.rota}`))].sort().join(" | ");
  passa("o Tenancy só recebeu leituras, das duas rotas da pessoa", unicas === "GET /os/me/esperam-voce | GET /os/me/maquinas" && dela.length === 4, `${dela.length} pedidos: ${unicas}`);
  passa("e nada foi com elas: nem corpo, nem nome de sessão", dela.every((c) => !c.corpo && !/Vitrine|Terminal da casa|Ateli/.test(decodeURIComponent(c.rota) + c.cabecalhos)));
  passa("em toda a prova, a única escrita foi entrar", chegou.filter((c) => c.metodo !== "GET").map((c) => c.rota).join() === "/auth/login");

  // O Tenancy cai com a página aberta.
  cortar = true;
  await clicar("Ler de novo");
  await ate("a nota da queda", async () => (await textos()).includes("Sem conexão. O que está aqui foi lido às"));
  passa("sem conexão, nenhuma notícia é de agora", !(await todosOsTextos(".cn-mq-noticia")).some((n) => n.includes("agora")));
  passa("o Tenancy cai: fica o que se leu, com a hora, e a parte daqui segue inteira", (await todosOsTextos("[data-maquina]")).length === 3 && (await todosOsTextos("[data-numero] dd")).join() === "2,0,0,2");
  await js(`document.querySelector("[data-regiao=outras-maquinas]").scrollIntoView();`);
  await espera(300);
  await foto("4-sem-conexao");
  cortar = false;

  // O menu, com um item a mais.
  for (const [l, a] of [[1024, 728], [1280, 800], [1600, 900]]) {
    const r = await medirMenu(l, a);
    passa(`o menu cabe em ${r.janela}`, r.passa === 0 && r.cortados.length === 0 && r.linhas >= 32, JSON.stringify(r));
    if (a === 728) await foto("5-janela-baixa");
  }

  passa("nada que esta página fez mexeu nas sessões: os mesmos processos", rodando() === dePe, `${dePe} e ${rodando()}`);
  await js(`document.querySelectorAll("[data-aberta]")[0].click();`);
  await ate("a sessão", () => temNaTela("[data-pagina=bancada]"));
  passa("um toque leva à sessão", (await js(`return document.querySelector(".linha-da-sessao.ativa")?.textContent ?? "";`)).includes("Vitrine de verão"));

  // A mesma conta da pergunta de sair.
  await js(`window.dispatchEvent(new Event("tenancy:sair"));`);
  await ate("a pergunta", async () => (await textos()).includes("Sair encerra o Claude que está aberto."));
  passa("a pergunta de sair conta o mesmo: 1 da IA", true);
  await clicar("Ficar");
} catch (e) {
  passa("a prova correu até o fim", false, e.message);
  await foto("falha").catch(() => {});
} finally {
  servidor.close();
  driver?.kill();
  for (const p of daCasa()) if (p.pid !== process.pid) try { process.kill(p.pid, "SIGKILL"); } catch { /* já saiu */ }
  await espera(300);
  rmSync(casa, { recursive: true, force: true });
}
console.log(`${resultados.filter(Boolean).length} de ${resultados.length}`);
process.exit(resultados.every(Boolean) ? 0 : 1);
