// A prova de "do cartão nasce a sessão" no app de verdade, no Linux: um dia inteiro sem abrir o Quadro. Com a
// cara nova desligada, nenhum cartão no Agora e nenhuma leitura a mais. Com ela: Começar abre a sessão, a IA recebe o
// pedido, o cartão vai a Fazendo dez segundos depois; a sessão fechada pergunta do Feito, e só a resposta da pessoa o
// leva; Fechar o dia mostra o que ficou. Servidor falso neste computador, casa temporária e a CLI de mentira.
// Precisa do mesmo que o `p3-app.mjs`.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/do-cartao-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "do-cartao-fotos"));
const PORTA = Number(process.env.PORTA ?? 4461);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
mkdirSync(fotos, { recursive: true });
mkdirSync(join(casa, "Brain"), { recursive: true });
mkdirSync(join(casa, ".local/bin"), { recursive: true });
writeFileSync(join(casa, ".profile"), 'PATH="$HOME/.local/bin:$PATH"\nPS1="lia$ "\n');
symlinkSync(join(raiz, "scripts/linux/cli-de-mentira.mjs"), join(casa, ".local/bin/claude"));

const parte = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const chave = `${parte({ alg: "none" })}.${parte({ sub: "p-lia", exp: Math.floor(Date.now() / 1000) + 3600 })}.prova`;
const linhas = [{ id: "l-1", slug: "ATELIE", kind: "CASA", nome: "Ateliê", markKey: "atelie", papel: "ADMIN" }];
const hoje = new Date().toISOString().slice(0, 10);
const cartao = (id, title, status, sourceKey = null) => ({ id, title, kind: "TAREFA", status, archived: false, sourceKey, dueAt: null, assigneeId: "p-lia", product: { line: { slug: "ATELIE" } } });
const cartoes = [cartao("a", "Foto da vitrine", "BACKLOG"), cartao("b", "Cartaz da porta", "FAZENDO"), cartao("f", "Cobrar a fatura vencida", "BACKLOG", "invoice_overdue:1")];
const um = (id) => cartoes.find((c) => c.id === id);
let fechadoEm = null;

const gravou = [];
const lidas = [];
/** O que a API responde, com memória: o app e quem confere pela web leem daqui. */
function responder(metodo, url, corpo) {
  const [rota, query = ""] = url.split("?");
  if (metodo === "GET") {
    lidas.push(url);
    if (rota === "/tasks") return query.includes("assigneeId=") ? cartoes.filter((c) => c.status === "BACKLOG" || c.status === "FAZENDO") : [];
    const c = cartoes.find((x) => rota === `/tasks/${x.id}`);
    if (c) return c;
    return {
      "/auth/me": { id: "p-lia", name: "Lia Pereira", email: "lia@exemplo.invalid", role: "ADMIN", casaAccess: true, fechaEmFeito: "todas", linhas },
      "/lines/minhas": linhas,
      "/hoje/fecho": { dia: hoje, fechadoEm, itens: [{ id: "dinheiro", titulo: "A fila da semana", texto: "fica: 2 pagamentos vencem hoje" }] },
      "/absences/pending": [],
      "/team-polls": [],
      "/tasks/review/blocos": { devolvidos: [] },
    }[rota];
  }
  if (rota === "/auth/login") return { token: chave };
  gravou.push(`${metodo} ${rota} ${JSON.stringify(corpo)}`);
  const c = cartoes.find((x) => rota === `/tasks/${x.id}/status`);
  return c && ((c.status = corpo.status), c);
}
const servidor = createServer((q, r) => {
  let texto = "";
  q.on("data", (p) => (texto += p)).on("end", () => {
    const data = responder(q.method, q.url.replace("/api/v1", ""), texto ? JSON.parse(texto) : null);
    r.writeHead(data === undefined ? 404 : 200, { "content-type": "application/json" }).end(JSON.stringify(data === undefined ? { message: "Not Found" } : { data, message: "ok" }));
  });
});
const portaDoServidor = await new Promise((pronto) => servidor.listen(0, "127.0.0.1", () => pronto(servidor.address().port)));
const naWeb = async (rota) => (await (await fetch(`http://127.0.0.1:${portaDoServidor}/api/v1${rota}`)).json()).data;
mkdirSync(join(casa, ".config/novasce"), { recursive: true });
writeFileSync(join(casa, ".config/novasce/tenancy.json"), JSON.stringify({ api: `http://127.0.0.1:${portaDoServidor}/api/v1`, web: `http://127.0.0.1:${portaDoServidor}` }));

const env = { ...process.env, HOME: casa, XDG_DATA_HOME: join(casa, ".local/share"), WEBKIT_DISABLE_DMABUF_RENDERER: "1", LIBGL_ALWAYS_SOFTWARE: "1", SHELL: "/bin/bash", NO_AT_BRIDGE: "1", TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" };
delete env.TENANCY_API;
// Nada de credencial de quem roda a prova chega às CLIs.
for (const k of Object.keys(env)) if (/^(ANTHROPIC|CLAUDE|OPENAI|CODEX)/.test(k)) delete env[k];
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
const clicar = (comeco) => ate(`o botão ${comeco}`, () => js(`const b = [...document.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim().startsWith(arguments[0]) && !x.disabled); if (b) b.click(); return !!b;`, comeco));
const foto = async (nome) => writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64"));
const diz = (id) => js(`return document.querySelector('[data-cartao="' + arguments[0] + '"] [role=status]')?.textContent ?? null;`, id);
const botoes = (id) => js(`return [...document.querySelectorAll('[data-cartao="' + arguments[0] + '"] button')].map((b) => b.textContent).join();`, id);
const pe = () => js(`return document.querySelector(".pe-da-janela")?.textContent ?? "";`);
async function digitar(campo, valor) {
  const id = Object.values(await http("POST", `/session/${s}/element`, { using: "css selector", value: `input[name=${campo}]` }))[0];
  await http("POST", `/session/${s}/element/${id}/value`, { text: valor });
}

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: join(raiz, "target/debug/novasce-tenancy"), args: [] } } } })).sessionId;
  await ate("a tela de entrar", () => ha("input[name=email]"));
  await js(`localStorage.setItem("tenancy.escolhas", JSON.stringify({ modoAvancado: true, tema: "claro" })); location.reload();`);
  await espera(800);
  await ate("a tela de entrar de novo", () => ha("input[name=email]"));
  await digitar("email", "lia@exemplo.invalid");
  await digitar("senha", "senha-inventada-na-prova");
  await js(`document.querySelector("form button[type=submit], form .primario").click();`);
  await ate("a lista do Agora", () => ha('[data-item="hoje-dinheiro"]'));
  await clicar("Ler de novo");
  await espera(1200);
  const dosMeus = () => lidas.filter((r) => r.startsWith("/tasks?assigneeId=")).length;
  passa("desligada: nenhum cartão no Agora e nenhuma leitura a mais", dosMeus() === 0 && !(await ha("[data-cartao], .cn-agora")));

  const trocarDeCara = async () => {
    await clicar("Ajustes");
    await clicar("Cara nova");
    await clicar("Agora");
  };
  await trocarDeCara();
  await ate("os cartões", () => ha('[data-cartao="meu-a"]'));
  const tres = [await botoes("meu-a"), await botoes("meu-b"), await botoes("meu-f")].join(" | ");
  passa("Começar só no cartão que nasceu à mão; o da fatura abre a web", tres === "Começar,Abrir | Começar,Abrir | Abrir o cartão", tres);
  await js(`document.querySelector('[data-cartao="meu-f"]').scrollIntoView({ block: "end" });`);
  await espera(200);
  await foto("1-do-quadro");

  // De manhã: começar. Desfazer na primeira vez, para valer na segunda.
  await clicar("Começar: Foto da vitrine");
  await ate("o Desfazer no pé", async () => (await pe()).includes("vai para Fazendo"));
  await clicar("Desfazer");
  await ate("a IA com o pedido", () => existsSync(join(casa, "pedido.txt")));
  const pedido = readFileSync(join(casa, "pedido.txt"), "utf8");
  passa("a sessão nasce com o nome do cartão, e a IA recebe o pedido", pedido.startsWith("Vamos fazer: Foto da vitrine\n") && (await js(`return document.querySelector("[data-regiao=cabeca-da-sessao] .nome")?.textContent;`)) === "Foto da vitrine", pedido.split("\n")[0]);
  await espera(11_000);
  passa("desfeito, nada sai", gravou.length === 0);
  await clicar("Agora");
  await clicar("Levar para Fazendo: Foto da vitrine");
  const t0 = Date.now();
  await ate("o cartão em Fazendo", () => gravou.length === 1, 14_000);
  passa("dez segundos depois do toque, um pedido só leva a Fazendo", gravou[0] === 'PATCH /tasks/a/status {"status":"FAZENDO"}' && Date.now() - t0 > 9_000 && (await naWeb("/tasks/a")).status === "FAZENDO", `${gravou[0]}, ${Date.now() - t0} ms`);
  await ate("a linha com a sessão", async () => (await botoes("meu-a")) === "Abrir a sessão,Abrir");

  // No fim: a sessão fecha, e o app pergunta.
  await clicar("Abrir a sessão: Foto da vitrine");
  await clicar("Fechar a sessão");
  await clicar("encerrar");
  await ate("a pergunta", () => ha('[data-regiao="cartao-da-sessao"]'));
  await foto("2-a-pergunta");
  await espera(11_000);
  passa("sem resposta, o cartão fica onde está", gravou.length === 1 && um("a").status === "FAZENDO");
  await clicar("Agora");
  passa("a mesma pergunta na linha do cartão", (await diz("meu-a")) === "A sessão terminou. O cartão vai para Feito?" && (await botoes("meu-a")) === "Levar para Feito,Ainda não", await diz("meu-a"));

  // Outro cartão, já em Fazendo: começar não grava nada.
  await clicar("Começar: Cartaz da porta");
  await ate("o segundo pedido", () => readFileSync(join(casa, "pedido.txt"), "utf8").startsWith("Vamos fazer: Cartaz da porta"));
  await espera(500);
  passa("cartão que já estava em Fazendo só abre a sessão", gravou.length === 1);

  // Fechar o dia: as perguntas que faltam e a hora do fecho que a web gravou.
  await clicar("Agora");
  await clicar("Fechar o dia");
  await ate("os cartões no fecho", () => ha('[data-cartao="fecho-a"]'));
  await espera(600);
  const noFecho = `${await botoes("fecho-a")} | ${await diz("fecho-b")}`;
  passa("Fechar o dia mostra o que espera resposta e o que segue aberto", noFecho === "Levar para Feito,Ainda não | Segue em Fazendo, com a sessão aberta.", noFecho);
  await foto("3-fechar-o-dia");
  await clicar("Levar para Feito: Foto da vitrine");
  fechadoEm = new Date().toISOString();
  await ate("o Feito", () => gravou.length === 2, 14_000);
  await ate("a linha sair", async () => !(await ha('[data-cartao="fecho-a"]')));
  passa("com a resposta, vai a Feito uma vez, e a web já vê", gravou[1] === 'PATCH /tasks/a/status {"status":"FEITO"}' && (await naWeb("/tasks/a")).status === "FEITO", gravou[1]);
  await ate("a hora do fecho", () => js(`return document.body.innerText.includes("O seu dia fechou às");`));
  await foto("4-dia-fechado");
  passa("o dia inteiro sem abrir o Quadro", !lidas.some((r) => r.startsWith("/task-views")) && gravou.length === 2, gravou.join(" | "));

  await clicar("Agora não");

  // A IA do outro cartão morre no meio: cair não é terminar.
  const daCli = () => readdirSync("/proc").filter((p) => /^\d+$/.test(p)).filter((p) => {
    try {
      return readFileSync(`/proc/${p}/cmdline`, "utf8").split("\0").some((a) => a === join(casa, ".local/bin/claude"));
    } catch {
      return false;
    }
  });
  const daIa = daCli();
  if (daIa.length !== 1) throw new Error(`esperava uma CLI de pé, há ${daIa.length}`);
  process.kill(Number(daIa[0]), "SIGKILL");
  await ate("a linha da que caiu", async () => ((await diz("meu-b")) ?? "").includes("parou"));
  const caiu = `${await diz("meu-b")} | ${await botoes("meu-b")}`;
  passa("a sessão que caiu não pergunta se o cartão vai para Feito", caiu === "A sessão parou antes de terminar. O cartão segue em Fazendo. | Abrir a sessão,Abrir", caiu);
  await js(`document.querySelector('[data-cartao="meu-b"]').scrollIntoView({ block: "center" });`);
  await foto("5-a-que-caiu");
  await clicar("Abrir a sessão: Cartaz da porta");
  await espera(500);
  passa("nem na página da sessão, e nada se grava", !(await ha("[data-regiao=cartao-da-sessao]")) && gravou.length === 2);

  await trocarDeCara();
  await ate("a cara de hoje", () => ha(".lateral"));
  const antes = dosMeus();
  await clicar("Ler de novo");
  await espera(1200);
  passa("desligada de novo: os cartões somem e a leitura para", dosMeus() === antes && !(await ha("[data-cartao], [data-regiao=cartao-da-sessao]")));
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
