// A prova da cara nova no app de verdade, no Linux: ligar e desligar com uma sessão aberta
// não encerra nenhum processo, as páginas abrem na janela nova, e a escolha continua depois
// de fechar e abrir. Servidor falso neste computador, casa temporária.
// Precisa do mesmo que o `p3-app.mjs`; num computador em uso, dentro de um `dbus-run-session`.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/cara-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "cara-fotos"));
const PORTA = Number(process.env.PORTA ?? 4458);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
mkdirSync(fotos, { recursive: true });
const porEnviar = join(casa, "Brain/envios/a-enviar/2026-11-26 Oficina - as medidas");
mkdirSync(porEnviar, { recursive: true });
writeFileSync(join(porEnviar, "mensagem.txt"), "As medidas seguem em anexo.\n");
writeFileSync(join(porEnviar, "LEIA.txt"), "PARA QUEM: Oficina\nPOR ONDE: e-mail\nPRECISA VOLTAR: a confirmação\n");

const parte = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const chave = `${parte({ alg: "none" })}.${parte({ sub: "p-lia", exp: Math.floor(Date.now() / 1000) + 3600 })}.prova`;
const linhas = [{ id: "l-1", slug: "ATELIE", kind: "CASA", nome: "Ateliê", markKey: "atelie", papel: "ADMIN" }, { id: "l-2", slug: "LOJA", kind: "LINHA", nome: "Loja", markKey: "loja", papel: "SOCIO" }];
const cartao = (id, title) => ({ id, title, kind: "FEATURE", status: "REVIEW", archived: false, product: { line: { slug: "ATELIE" } } });
const RESPOSTAS = {
  "/auth/login": { token: chave },
  "/auth/me": { id: "p-lia", name: "Lia Pereira", email: "lia@exemplo.invalid", role: "ADMIN", casaAccess: true, linhas },
  "/lines/minhas": linhas,
  "/hoje/fecho": { dia: new Date().toISOString().slice(0, 10), itens: [{ id: "chamados", titulo: "Os chamados", texto: "fica: 1 sem resposta há 3 horas" }, { id: "cartoes", titulo: "Meus cartões", texto: "fica: 2 vencem hoje" }] },
  "/tasks": [cartao("t-1", "Página de contato"), cartao("t-2", "Fotos da vitrine")],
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
/** Os shells que o app abriu nesta casa, pelo número e pelo início de cada um. */
const shells = () =>
  readdirSync("/proc").filter((p) => /^\d+$/.test(p)).flatMap((p) => {
    try {
      if (!readFileSync(`/proc/${p}/environ`, "utf8").includes(`HOME=${casa}`) || !/\bbash\b/.test(readFileSync(`/proc/${p}/cmdline`, "utf8"))) return [];
      return [`${p}@${readFileSync(`/proc/${p}/stat`, "utf8").split(") ")[1].split(" ")[19]}`];
    } catch {
      return [];
    }
  }).join();

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  await abrirApp();
  await ate("a tela de entrar", () => ha("input[name=email]"));
  passa("nasce com a cara de hoje", (await ha(".lateral")) && !(await ha("[data-cara]")));
  await digitar("email", "lia@exemplo.invalid");
  await digitar("senha", "senha-inventada-na-prova");
  await clicar("Entrar", "form");
  await clicar("Ajustes");
  await clicar("Modo avançado");
  await clicar("Nova sessão");
  await clicar("Abrir");
  await ate("a sessão", () => ha("[data-regiao=cabeca-da-sessao]"));
  const antes = await ate("o shell", shells);

  await clicar("Ajustes");
  await clicar("Cara nova");
  await ate("a janela nova", () => ha(".cn-menu"));
  await espera(500);
  passa("ligar com uma sessão aberta não troca nem encerra processo", shells() === antes, antes);
  passa("as letras do pacote carregaram", await js(`return document.fonts.check('15px "Inter Tight"') && document.fonts.check('italic 30px "Instrument Serif"');`));
  for (const [nome, pagina] of [["Quadro", "quadro"], ["Notas", "notas"], ["Mensagens", "mensagens"], ["Para continuar", "para-continuar"], ["Envios", "envios"], ["Relatório", "relatorio"], ["Sessões", null], ["Agora", "agora"]]) {
    await clicar(nome, ".cn-menu");
    await ate(nome, () => ha(pagina ? `[data-pagina=${pagina}]` : "[data-regiao=cabeca-da-sessao]"));
  }
  passa("as páginas abrem na janela nova", true);
  // Nas duas larguras, nada do menu passa da coluna dele: o que passa some sob o cartão da página.
  for (const largura of [1024, 1264]) {
    await http("POST", `/session/${s}/window/rect`, { width: largura, height: 728 });
    await espera(600);
    const [alem, quem] = await js(`const m = document.querySelector(".cn-menu"); const fim = m.getBoundingClientRect().right - parseFloat(getComputedStyle(m).paddingRight); return [...m.querySelectorAll("*")].map((e) => [Math.round((e.getBoundingClientRect().right - fim) * 10) / 10, String(e.className?.baseVal ?? e.className) || e.tagName]).sort((a, b) => b[0] - a[0])[0];`);
    passa(`o menu cabe na coluna dele, na janela de ${largura}`, alem <= 0, `${alem} px além, em ${quem}`);
    const cortados = await js(`return [...document.querySelectorAll(".cn-item > span:first-of-type")].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent).join(", ");`);
    passa(`nenhum nome do menu sai cortado, na janela de ${largura}`, !cortados, cortados);
    await foto(`4-menu-${largura}`);
  }

  // Os Envios são uma aba das Mensagens: o Enviei move a pasta de verdade, e o Desfazer a traz de volta.
  await clicar("Mensagens", ".cn-menu");
  await ate("a aba dos Envios", () => js(`const b = document.querySelector("[data-regiao=aba-envios]"); if (b) b.click(); return !!b;`));
  await ate("o envio", () => ha("[data-pagina=envios].cara [data-envio]"));
  const naAba = () => js(`return document.querySelector("[data-numero=envios]").textContent;`);
  const antesDoEnvio = await naAba();
  await clicar("Enviei", ".conteudo");
  await ate("a pasta andar", () => existsSync(join(casa, "Brain/envios/aguardando-resposta/2026-11-26 Oficina - as medidas/enviado-em.txt")));
  await ate("o número acertar", async () => (await naAba()) === "");
  await clicar("Desfazer");
  await ate("a pasta voltar", () => existsSync(join(porEnviar, "mensagem.txt")) && !existsSync(join(porEnviar, "enviado-em.txt")));
  passa("na aba dos Envios, Enviei move a pasta e Desfazer a traz de volta", antesDoEnvio === "1", antesDoEnvio);
  await foto("3-envios");
  await clicar("Agora", ".cn-menu");
  await ate("a lista do Agora", () => ha("[data-item=review-ATELIE]"));
  await espera(1500);
  const conta = await js(`return [document.querySelector("[data-regiao=contador-agora]").textContent, String(document.querySelectorAll("[data-item]").length)];`);
  passa("o número ao lado de Agora conta o que a tela conta", conta[0] === conta[1] && conta[0] !== "0", conta.join(" e "));
  await foto("1-agora-novo");
  const escolher = (slug) => js(`const s = document.querySelector("select[aria-label=Linha]"); s.value = arguments[0]; s.dispatchEvent(new Event("change", { bubbles: true }));`, slug);
  await escolher("LOJA");
  await ate("a linha sem cartão", () => js(`return document.querySelector(".cn-sem-cartao")?.textContent === "Nenhum cartão nesta linha. Fora de Loja, 2 esperam você: Ateliê 2.";`));
  passa("a linha sem cartão diz onde eles estão", true);
  await js(`document.querySelector(".cn-cartoes").scrollIntoView();`);
  await foto("2-linha-sem-cartao");
  await escolher(await js(`return document.querySelector("select[aria-label=Linha] option").value;`));
  await ate("os cartões de volta", () => js(`return document.querySelectorAll("[data-cartao]").length === 2;`));
  const desenho = () => js(`return document.querySelector(".cn-frequencia").toDataURL();`);
  const parado = await desenho();
  await espera(700);
  passa("sem ninguém trabalhando, a frequência descansa", (await desenho()) === parado);

  await clicar("Ajustes");
  await clicar("Cara nova");
  await ate("a janela de hoje", () => ha(".lateral"));
  passa("desligar também não mexe na sessão", shells() === antes && !(await ha("[data-cara], .cara")));
  await clicar("Cara nova");
  await espera(300);
  await http("DELETE", `/session/${s}`);
  await abrirApp();
  await ate("a janela nova", () => ha(".cn-menu"));
  passa("fechou e abriu: a cara nova continua ligada", true);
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
