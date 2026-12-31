// A prova das Mensagens no app de verdade, no Linux: o binário aberto pelo WebKitWebDriver numa casa
// temporária, contra o servidor de mentira das Conversas neste computador. A rede é a do Rust e o
// disco é de verdade: a resposta que se perde, o app morto com a mensagem indo e o texto que volta.
// Só morre o processo que esta prova abriu. Precisa do mesmo que o `p3-app.mjs`. Num computador em
// uso, rode dentro de um `dbus-run-session`, para não encostar no chaveiro da pessoa.
// Com `CARA=nova`, a mesma prova corre com a cara nova ligada.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/mensagens-app.mjs <pasta das fotos>
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ServidorDasMensagens } from "../../pacotes/mensagens/src/ensaio.ts";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const binario = realpathSync(process.env.BINARIO ?? join(raiz, "target/debug/novasce-tenancy"));
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "mensagens-fotos"));
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
mkdirSync(fotos, { recursive: true });
if (spawnSync("secret-tool", ["lookup", "service", "novasce", "account", "tenancy-sessao"], { encoding: "utf8" }).stdout?.trim()) {
  console.error("Há uma conta de verdade no chaveiro desta sessão. Rode dentro de um dbus-run-session.");
  process.exit(2);
}

const LIA = { id: "p-lia", name: "Lia Pereira" };
const ANA = { id: "p-ana", name: "Ana Luz" };
const HOSTIL = `<img src=x onerror="window.invadiu=1"> <script>window.invadiu=1</script> [clique](javascript:alert(1)) https://exemplo.invalid/a`;
const mentira = new ServidorDasMensagens([{ id: "cv-loja", kind: "LINHA", nome: "Loja" }, { id: "cv-ana", kind: "DIRETA", nome: "Ana Luz" }, { id: "cv-fora", kind: "CLIENTE", nome: "Padaria Exemplo" }], LIA, Date.now);
for (let i = 0; i < 120; i++) mentira.por("cv-loja", ANA, `Mensagem ${i} do canal.`, 9_000_000 - i * 1000);
mentira.por("cv-ana", ANA, HOSTIL, 60_000);
const maeDoFio = mentira.por("cv-loja", ANA, "Quem fecha hoje?", 90_000);
mentira.por("cv-loja", ANA, "Eu fecho, e aviso aqui também.", 80_000, { parentId: maeDoFio.id, tambemNoCanal: true });
mentira.por("cv-fora", { id: "p-fora", name: "Padaria Exemplo" }, "Bom dia!", 50_000);

/** O que fazer com o próximo pedido que grava uma mensagem: gravar e responder, gravar e cair, gravar e nunca responder, ou gravar e responder só com o `soltar`. */
let aoGravar = "responde";
let soltar = () => {};
/** Quanto cada leitura de uma conversa demora, em ms. */
let demora = 0;
let semPapel = false;
const recebidos = [];
const parte = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const chave = `${parte({ alg: "none" })}.${parte({ sub: LIA.id, exp: Math.floor(Date.now() / 1000) + 3600 })}.prova`;
const servidor = createServer(async (q, r) => {
  let corpo = "";
  for await (const c of q) corpo += c;
  const rota = q.url.replace("/api/v1", "");
  recebidos.push({ metodo: q.method, rota, cabecalhos: q.headers, corpo });
  const dizer = (status, texto) => r.writeHead(status, { "content-type": "application/json" }).end(texto);
  if (rota === "/auth/me") return dizer(200, JSON.stringify({ data: { ...LIA, email: "lia@exemplo.invalid", casaAccess: true, linhas: [{ slug: "LOJA", kind: "CASA", nome: "Loja", papel: "DEV" }] } }));
  if (semPapel) return dizer(403, JSON.stringify({ message: "Forbidden", code: "MODULO_DESLIGADO" }));
  const resposta = mentira.responder({ metodo: q.method, corpo: corpo || undefined }, rota);
  if (!resposta) return dizer(404, "{}");
  if (q.method === "POST" && rota.endsWith("/mensagens")) {
    if (aoGravar === "cai") return q.socket.destroy();
    if (aoGravar === "cala") return;
    if (aoGravar === "espera") await new Promise((f) => (soltar = f));
  }
  if (demora && q.method === "GET" && /^\/conversas\/[^/]+\/mensagens/.test(rota)) await espera(demora);
  dizer(resposta.status, resposta.corpo);
});
const portaDoServidor = await new Promise((pronto) => servidor.listen(0, "127.0.0.1", () => pronto(servidor.address().port)));
const gravar = (caminho, texto, modo) => (mkdirSync(dirname(join(casa, caminho)), { recursive: true, mode: 0o700 }), writeFileSync(join(casa, caminho), texto, { mode: modo }));
gravar(".config/novasce/tenancy.json", JSON.stringify({ api: `http://127.0.0.1:${portaDoServidor}/api/v1` }));
gravar(".local/state/novasce/tenancy-sessao", chave, 0o600);

const env = { ...process.env, HOME: casa, XDG_DATA_HOME: join(casa, "dados"), XDG_CACHE_HOME: join(casa, "cache"), SHELL: "/bin/bash", WEBKIT_DISABLE_DMABUF_RENDERER: "1", LIBGL_ALWAYS_SOFTWARE: "1", NO_AT_BRIDGE: "1", TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" };
for (const v of ["TENANCY_API", "XDG_STATE_HOME", "XDG_CONFIG_HOME"]) delete env[v];

const resultados = [];
const passa = (nome, ok, extra = "") => {
  resultados.push(!!ok);
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}${extra ? `: ${extra}` : ""}`);
};
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (nome, f, ms = 15_000) => {
  for (const fim = Date.now() + ms; ; await espera(40)) {
    const v = await f();
    if (v) return v;
    if (Date.now() > fim) throw new Error(`não aconteceu: ${nome}`);
  }
};
/** Os processos do app que rodam com a casa desta prova. */
const doApp = () =>
  readdirSync("/proc").filter((p) => /^\d+$/.test(p)).filter((p) => {
    try {
      return readlinkSync(`/proc/${p}/exe`) === binario && readFileSync(`/proc/${p}/environ`, "utf8").split("\0").includes(`HOME=${casa}`);
    } catch {
      return false;
    }
  }).map(Number);

let porta = Number(process.env.PORTA ?? 4490);
let driver, s, pid, saidaDoApp = "";
async function http(metodo, caminho, corpo) {
  const r = await fetch(`http://127.0.0.1:${porta}${caminho}`, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo), headers: { "content-type": "application/json" } });
  const j = await r.json();
  if (j.value?.error) throw new Error(`${j.value.error}: ${j.value.message}`);
  return j.value;
}
const js = (script, ...args) => http("POST", `/session/${s}/execute/sync`, { script, args });
const na = (nome, script, ...args) => ate(nome, () => js(script, ...args));
const clicar = (rotulo) => na(`o botão ${rotulo}`, `const b = [...document.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim() === arguments[0] && !x.disabled); if (b) b.click(); return !!b;`, rotulo);
const conversa = (id) => na(`a conversa ${id}`, `const b = document.querySelector('[data-conversa="' + arguments[0] + '"]'); if (b) b.click(); return !!b && !!document.querySelector("[data-aberta='" + arguments[0] + "'] [data-mensagem]");`, id);
const digitar = (t) => js(`const c = document.querySelector("textarea"); c.focus(); c.select(); document.execCommand("insertText", false, arguments[0]);`, t);
/** Segue digitando no fim do que já está na caixa. */
const seguir = (t) => js(`const c = document.querySelector("textarea"); c.focus(); c.setSelectionRange(c.value.length, c.value.length); document.execCommand("insertText", false, arguments[0]);`, t);
const caixa = () => js(`return document.querySelector("textarea").value;`);
const aviso = () => js(`return document.querySelector(".msg-aviso").textContent;`);
const foto = async (nome) => (await espera(250), writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64")));
async function abrir() {
  porta++;
  driver = spawn("WebKitWebDriver", [`--port=${porta}`], { env, stdio: ["ignore", "pipe", "pipe"] });
  for (const f of [driver.stdout, driver.stderr]) f.on("data", (d) => (saidaDoApp += d));
  await ate("o driver", () => fetch(`http://127.0.0.1:${porta}/status`).then(() => true, () => false));
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: binario, args: [] } } } })).sessionId;
  pid = doApp()[0];
  await na("a janela", `return !!document.querySelector(".lateral, .cn-menu");`);
  if (process.env.CARA === "nova" && !(await js(`return !!document.querySelector(".cn-menu");`))) {
    await clicar("Ajustes");
    await clicar("Cara nova");
    await na("a cara nova", `return !!document.querySelector(".cn-menu");`);
  }
  await clicar("Mensagens");
  await na("a lista", `return document.querySelectorAll("[data-conversa]").length === 3;`);
}
/** A queda: SIGKILL só no processo que esta prova abriu. */
async function matar() {
  if (!pid || readlinkSync(`/proc/${pid}/exe`) !== binario) throw new Error("não achei o processo que abri");
  process.kill(pid, "SIGKILL");
  driver.kill();
  await ate("o app morrer", () => !doApp().length);
}
const rascunhos = () => readdirSync(join(casa, "dados"), { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /^mensagens\d*\.rascunho$/.test(e.name)).map((e) => join(e.parentPath, e.name));
const escritas = () => recebidos.filter((p) => p.metodo === "POST" && p.rota.endsWith("/mensagens"));
const lidas = () => recebidos.filter((p) => p.rota.endsWith("/lido"));
const DUVIDA = /^Não dá para saber se a mensagem foi gravada/;

try {
  await abrir();
  passa("a lista chega pela rede do app, sem o X-Linha", recebidos.some((p) => p.rota === "/conversas" && p.cabecalhos.authorization === `Bearer ${chave}` && !("x-linha" in p.cabecalhos)));
  await conversa("cv-ana");
  const h = await js(`return [document.querySelector(".msg-texto").textContent, document.querySelectorAll("[data-pagina=mensagens] img, [data-pagina=mensagens] a, [data-pagina=mensagens] script").length, window.invadiu ?? null];`);
  passa("texto hostil é só texto", h[0] === HOSTIL && h[1] === 0 && h[2] === null);
  const comFoco = await js(`return document.hasFocus();`);
  await espera(400);
  passa(`lida só com a janela na frente (aqui ela ${comFoco ? "tem" : "não tem"} o foco)`, (lidas().length > 0) === comFoco, `${lidas().length} marcas`);

  await conversa("cv-loja");
  const noFim = `const r = document.querySelector("[data-regiao=msg-rolo]"); return Math.round(r.scrollHeight - r.scrollTop - r.clientHeight);`;
  const fim = await js(noFim);
  await js(`document.querySelector("[data-regiao=msg-rolo]").scrollTop = 0;`);
  const deAntes = await js(`const m = document.querySelector("[data-mensagem]"); window.a = m; return Math.round(m.getBoundingClientRect().top);`);
  await clicar("Ver as anteriores");
  await na("as anteriores", `return document.querySelectorAll("[data-mensagem]").length === 100;`);
  const depoisDe = await js(`return Math.round(window.a.getBoundingClientRect().top);`);
  passa("abre no fim, e o passado que chega não empurra o que se lê", fim === 0 && Math.abs(depoisDe - deAntes) <= 1, `do fim ${fim} px, mexeu ${depoisDe - deAntes} px`);
  await foto("1-conversa");

  await conversa("cv-ana");
  await digitar("Levo a chave no sábado.");
  await espera(500);
  await matar();
  const arquivo = rascunhos();
  passa("o texto está num arquivo que só o usuário lê", arquivo.length === 1 && (statSync(arquivo[0]).mode & 0o777) === 0o600, arquivo.map((a) => (statSync(a).mode & 0o777).toString(8)).join());
  await abrir();
  await conversa("cv-ana");
  passa("o app morto no meio: o texto volta", (await caixa()) === "Levo a chave no sábado.");

  aoGravar = "cai";
  await clicar("Enviar");
  await ate("a dúvida", async () => DUVIDA.test(await aviso()));
  await foto("2-duvida");
  passa("a resposta se perde: a tela diz que não sabe, e não manda outra", escritas().length === 1 && (await js(`return [...document.querySelectorAll("button")].find((b) => b.textContent === "Enviar").disabled;`)));
  await clicar("Ler de novo");
  await ate("a leitura responder", async () => (await aviso()) === "A mensagem foi gravada.");
  passa("a leitura diz que gravou, e a caixa limpa", (await caixa()) === "" && escritas().length === 1);

  aoGravar = "cala";
  await digitar("Chego às nove.");
  await clicar("Enviar");
  await ate("o pedido chegar", () => escritas().length === 2);
  await matar();
  aoGravar = "responde";
  await abrir();
  await conversa("cv-ana");
  await ate("a leitura responder", async () => (await aviso()) === "A mensagem foi gravada.");
  passa("o app morto com a mensagem indo: volta como dúvida, a leitura resolve, e entra uma só", (await caixa()) === "" && escritas().length === 2 && mentira.mensagens.filter((m) => m.texto === "Chego às nove.").length === 1);
  await foto("3-resolvida");

  aoGravar = "espera";
  await digitar("Fecho a loja.");
  await clicar("Enviar");
  await ate("o pedido chegar", () => escritas().length === 3);
  await seguir(" Levo pão.");
  soltar();
  await na("a mensagem na tela", `return [...document.querySelectorAll(".msg-texto")].at(-1).textContent === "Fecho a loja.";`);
  passa("quem segue digitando enquanto a mensagem sai fica só com o que escreveu a mais", (await caixa()) === "Levo pão." && escritas().length === 3, await caixa());

  await digitar("Volto às nove.");
  await clicar("Enviar");
  await ate("o pedido chegar", () => escritas().length === 4);
  await digitar("Volto às dez.");
  soltar();
  await ate("o aviso", async () => /^A mensagem já foi enviada\./.test(await aviso()));
  passa("mudou o meio do texto: a caixa fica inteira, com o aviso", (await caixa()) === "Volto às dez.");
  await foto("4-ja-foi");

  aoGravar = "cala";
  await digitar("Estou indo");
  await clicar("Enviar");
  await ate("o pedido chegar", () => escritas().length === 5);
  await seguir(" agora");
  await espera(500);
  await matar();
  aoGravar = "responde";
  await abrir();
  await conversa("cv-ana");
  await ate("a leitura responder", async () => (await aviso()) === "A mensagem foi gravada.");
  passa("o app morto com a pessoa ainda digitando: a dúvida volta, e fica só o que faltava", (await caixa()) === "agora" && mentira.mensagens.filter((m) => m.texto === "Estou indo").length === 1, await caixa());

  await conversa("cv-loja");
  await js(`[...document.querySelectorAll("[data-mensagem]")].at(-1).querySelector(".msg-gestos button:last-child").click();`);
  await na("o fio pela mãe", `return document.querySelectorAll("[data-aberta='cv-loja/" + arguments[0] + "'] [data-mensagem]").length === 2;`, maeDoFio.id);
  passa("a resposta que também foi ao canal abre o fio pela mãe", true);
  await foto("5-fio");
  await clicar("Voltar");

  await conversa("cv-ana");
  demora = 12_000;
  await espera(1000);
  mentira.por("cv-ana", ANA, "Cheguei.", -1000);
  const pediu = Date.now();
  await ate("a leitura lenta", () => js(`return [...document.querySelectorAll(".msg-texto")].at(-1).textContent === "Cheguei.";`), 40_000);
  passa("a leitura que demora 12 s aparece, com o relógio de 10 s correndo", true, `${Math.round((Date.now() - pediu) / 1000)} s`);
  demora = 0;

  if (comFoco) {
    await ate("a marca", () => mentira.lidas["cv-ana"] >= mentira.mensagens.at(-1).em);
    mentira.lidas["cv-ana"] = new Date(Date.parse(mentira.mensagens.at(-1).em) - 1).toISOString();
    const numero = `return document.querySelector('[data-conversa="cv-ana"] .contador').textContent;`;
    await clicar("Atualizar");
    await na("o número", `return document.querySelector('[data-conversa="cv-ana"] .contador').textContent === "1";`);
    await espera(1500);
    const ficou = await js(numero);
    await conversa("cv-ana");
    await na("sem número", `return document.querySelector('[data-conversa="cv-ana"] .contador').textContent === "";`);
    passa("não lida na web: o número volta, a tela aberta não o desfaz, e abrir de novo marca", ficou === "1");
  } else console.log("não provado: a janela não tem o foco, e a marca de lida não sai");

  await digitar("Até lá.");
  await clicar("Enviar");
  await ate("a mensagem", () => mentira.mensagens.some((m) => m.texto === "Até lá."));
  await ate("o arquivo sair", () => rascunhos().length === 0);
  passa("enviada, o arquivo do rascunho sai do disco", true);

  await digitar("última tecla");
  await js(`window.dispatchEvent(new CustomEvent("tenancy:sair"));`).catch(() => {});
  await ate("o app sair", () => !doApp().length);
  driver.kill();
  await abrir();
  await conversa("cv-ana");
  passa("fechado logo depois da última tecla: o texto volta", (await caixa()) === "última tecla");

  await conversa("cv-fora");
  passa("de fora da empresa: só se lê", await js(`return document.querySelector("textarea").disabled;`));
  semPapel = true;
  await clicar("Atualizar");
  await na("o porquê", `return document.body.innerText.includes("As Mensagens não estão ligadas na sua empresa.") && !document.querySelector("[data-mensagem], [data-conversa]");`);
  passa("403: diz o porquê, tira o que não se alcança e não desloga", await js(`return document.body.innerText.includes("Lia Pereira");`));
  await foto("6-sem-permissao");
  semPapel = false;
  await clicar("Atualizar");
  await na("a lista", `return document.querySelectorAll("[data-conversa]").length === 3 && !!document.querySelector("[data-mensagem]");`);
  servidor.closeAllConnections();
  await new Promise((r) => servidor.close(r));
  await clicar("Atualizar");
  await na("sem conexão", `return document.querySelector(".msg-leitura").textContent.startsWith("Sem conexão. Lido ");`);
  passa("servidor fora do ar: o que se leu fica, dizendo de quando é", await js(`return document.querySelectorAll("[data-conversa]").length === 3 && !!document.querySelector("[data-mensagem]");`));
  await foto("7-sem-rede");
  passa("nada do que se escreveu foi à saída do app", !/Levo a chave|Chego às nove|Levo pão|Estou indo|última tecla/.test(saidaDoApp));
} catch (e) {
  passa("a prova chegou ao fim", false, e.message);
  await foto("falha").catch(() => {});
} finally {
  for (const p of doApp()) process.kill(p, "SIGKILL");
  driver?.kill();
  servidor.closeAllConnections();
  servidor.close();
  await espera(300);
  rmSync(casa, { recursive: true, force: true });
}
console.log(`${resultados.filter(Boolean).length} de ${resultados.length}`);
process.exit(resultados.every(Boolean) ? 0 : 1);
