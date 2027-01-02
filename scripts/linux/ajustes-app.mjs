// A prova dos Ajustes em cinco abas no app de verdade, no Linux: cada parte da página antiga está
// na aba que docs/ajustes.md diz, andar por elas não muda escolha nenhuma, o ? de cada tela
// entra por cima sem mover nada, e desligar devolve a página única. Servidor falso neste
// computador, casa temporária. Precisa do mesmo que o `cara-app.mjs`.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/ajustes-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "ajustes-fotos"));
const PORTA = Number(process.env.PORTA ?? 4462);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
mkdirSync(fotos, { recursive: true });
for (const p of ["_meta", ".claude"]) mkdirSync(join(casa, "Brain", p), { recursive: true });
writeFileSync(join(casa, "Brain/_meta/grupos.md"), "# Grupos\n\n## Oficina\ncor: food\nrepos: oficina\n\n## Cadernos\ncor: #2A5BD7\n");
/** Regras como a pessoa as tem, de mais de uma palavra: é com elas que o nome quebra de linha quando falta largura. */
const REGRAS = ["Bash(npm test)", "Bash(git status --short)", "Bash(git push origin HEAD)", "WebFetch(domain:docs.exemplo.invalid)", "Bash(npm run build --workspaces)", "Bash(git log --oneline -20)"];
writeFileSync(join(casa, "Brain/.claude/settings.local.json"), `${JSON.stringify({ permissions: { allow: REGRAS } })}\n`);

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

const escolhas = () => js(`return localStorage.getItem("tenancy.escolhas");`);
/** Só o que está à vista: o que fica numa aba fechada tem caixa zero. */
const aVista = (seletor) => js(`return [...document.querySelectorAll(arguments[0])].filter((e) => e.getClientRects().length).map((e) => (e.getAttribute("aria-label") ?? e.textContent).trim());`, seletor);
const aba = async (nome) => {
  await clicar(nome, ".aj-abas");
  await ate(`a aba ${nome}`, () => js(`return document.querySelector(".aj-abas [aria-selected=true]").textContent === arguments[0];`, nome));
  await espera(250);
};
const sobra = () => js(`const p = document.querySelector("[data-pagina=ajustes]"); return p.scrollWidth - p.clientWidth;`);

/** A largura do nome, e as regras com texto por cima do texto de outra, ou do vizinho na mesma linha. */
const regrasNaTela = () =>
  js(`
    const textos = [...document.querySelectorAll(".linha-de-regra")].flatMap((linha, n) =>
      [...linha.children].flatMap((e) => {
        const r = document.createRange();
        r.selectNodeContents(e);
        return [...r.getClientRects()].map((c) => ({ n, e, c }));
      }));
    const sobrepostas = new Set();
    for (const a of textos)
      for (const b of textos)
        if (a.e !== b.e && Math.min(a.c.right, b.c.right) - Math.max(a.c.left, b.c.left) > 1 && Math.min(a.c.bottom, b.c.bottom) - Math.max(a.c.top, b.c.top) > 1) sobrepostas.add(a.n);
    const nomes = [...document.querySelectorAll(".linha-de-regra code")];
    return { linhas: nomes.length, nome: Math.round(Math.min(...nomes.map((c) => c.getBoundingClientRect().width))), sobrepostas: sobrepostas.size };
  `);
/** Clica de verdade no meio de cada Revogar e devolve os que pegaram outro. O clique é anotado e não segue: nada se revoga aqui. */
async function revogarErrado() {
  await js(`window.pegou = (e) => { window.pego = e.target.closest("button")?.getAttribute("aria-label") ?? "nada"; e.stopImmediatePropagation(); e.preventDefault(); }; addEventListener("click", window.pegou, true);`);
  const errados = [];
  for (const regra of REGRAS) {
    const meio = await js(`window.pego = null; const b = [...document.querySelectorAll(".linha-de-regra button")].find((x) => x.getAttribute("aria-label") === arguments[0]); b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };`, `Revogar ${regra}`);
    await http("POST", `/session/${s}/actions`, { actions: [{ type: "pointer", id: "mouse", parameters: { pointerType: "mouse" }, actions: [{ type: "pointerMove", duration: 0, origin: "viewport", ...meio }, { type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }] }] });
    const pego = await ate(`o clique em Revogar ${regra}`, () => js(`return window.pego;`), 3000);
    if (pego !== `Revogar ${regra}`) errados.push(`${regra} pegou ${pego}`);
  }
  await js(`removeEventListener("click", window.pegou, true);`);
  return errados;
}

/** O que cada aba mostra, pelo título de cada parte: a tabela de docs/ajustes.md. */
const ABAS = {
  "Sessões": ["Sessões", "Grupos de sessões"],
  "A sua IA": ["Quem responde", `O que faz sem perguntar: ${REGRAS.length}`, "A sessão ajudante", "A sessão que caiu", "Abrir de longe"],
  Geral: ["Aparência", "Cores das ferramentas"],
  "Ligações": ["Contas do Claude"],
  Conta: ["Sua conta", "Versão"],
};

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  await abrirApp();
  await ate("a tela de entrar", () => ha("input[name=email]"));
  await digitar("email", "lia@exemplo.invalid");
  await digitar("senha", "senha-inventada-na-prova");
  await clicar("Entrar", "form");
  await clicar("Ajustes");
  await clicar("Modo avançado");
  await clicar("Nova sessão");
  await clicar("Abrir");
  await ate("a sessão", () => ha("[data-regiao=cabeca-da-sessao]"));
  const processos = await ate("o shell", shells);

  await clicar("Ajustes");
  await ate("as regras", () => ha(".linha-de-regra"));
  const controles = `[data-pagina=ajustes] :is(button, input, select, textarea):not([role=tab])`;
  const antigos = await aVista(controles);
  passa("desligada, a página é uma só, sem aba e sem ?", !(await ha(".aj-abas, .cn-ajuda, .cara")) && antigos.length > 15, `${antigos.length} controles`);
  await foto("0-desligada");
  const antes = JSON.parse(await escolhas());

  await clicar("Cara nova");
  await ate("as abas", () => ha(".aj-abas"));
  await ate("o interruptor à vista", async () => (await aVista(controles)).includes("Cara nova"));
  const vistos = [];
  let n = 1;
  for (const [nome, partes] of Object.entries(ABAS)) {
    await clicar("Agora", ".cn-menu");
    await clicar("Ajustes", ".cn-menu");
    await ate("os Ajustes", () => ha(".aj-abas"));
    if (nome !== "Sessões") await aba(nome);
    await ate(`as partes de ${nome}`, async () => JSON.stringify(await aVista("[data-pagina=ajustes] h2")) === JSON.stringify(partes)).catch(() => {});
    const titulos = await aVista("[data-pagina=ajustes] h2");
    passa(`${nome}: o que a tabela diz, em até dois cliques`, JSON.stringify(titulos) === JSON.stringify(partes) && (await sobra()) <= 0, titulos.join(", "));
    vistos.push(...(await aVista(controles)));
    await foto(`${n++}-${["sessoes", "a-sua-ia", "geral", "ligacoes", "conta"][n - 2]}`);
  }
  // A janela estreita: uma coluna só, e nada passa da borda.
  await http("POST", `/session/${s}/window/rect`, { width: 1024, height: 728 });
  const estreitou = await ate("a janela estreita", () => js(`return innerWidth <= 1100;`), 3000).catch(() => false);
  if (!estreitou) console.log("nota  a janela não estreitou aqui: a coluna única não foi conferida");
  else {
    const sobras = [];
    for (const nome of Object.keys(ABAS)) {
      await aba(nome);
      if ((await sobra()) > 0) sobras.push(nome);
    }
    await aba("Sessões");
    passa("na janela estreita, uma coluna e nada passa da borda", !sobras.length && (await js(`const [a, b] = document.querySelectorAll("[data-aba=sessoes] > .grupo"); return a.getBoundingClientRect().x === b.getBoundingClientRect().x;`)), sobras.join(", "));
    await foto("7-estreita");
    await http("POST", `/session/${s}/window/rect`, { width: 1264, height: 728 });
    await ate("a janela de volta", () => js(`return innerWidth > 1100;`));
  }
  // As regras dividem a aba com outras partes: o nome precisa caber, e cada Revogar ser o da sua linha.
  // Revogar grava na hora e não tem Desfazer.
  await aba("A sua IA");
  for (const [width, height] of [[1024, 728], [1264, 728], [1600, 1000]]) {
    await http("POST", `/session/${s}/window/rect`, { width, height });
    await ate(`a janela de ${width}`, () => js(`return innerWidth === arguments[0];`, width));
    await espera(250);
    const m = await regrasNaTela();
    passa(`em ${width}, nenhuma regra com texto por cima de outra`, m.linhas === REGRAS.length && m.sobrepostas === 0, `${m.sobrepostas} de ${m.linhas}, nome com ${m.nome} px`);
    const errados = await revogarErrado();
    passa(`em ${width}, o clique em cada Revogar pega o da sua regra`, !errados.length, errados.join("; ") || `${REGRAS.length} de ${REGRAS.length}`);
    await js(`document.querySelector(".regras").scrollIntoView({ block: "start" });`);
    await foto(`8-regras-${width}`);
  }
  passa("nenhuma regra saiu do arquivo", JSON.stringify(JSON.parse(readFileSync(join(casa, "Brain/.claude/settings.local.json"), "utf8")).permissions.allow) === JSON.stringify(REGRAS));
  await http("POST", `/session/${s}/window/rect`, { width: 1264, height: 728 });
  await ate("a janela de volta", () => js(`return innerWidth === 1264;`));
  const faltam = antigos.filter((x) => !vistos.includes(x));
  passa("todo controle da página antiga está em alguma aba", !faltam.length, faltam.join(", ") || `${antigos.length} de ${antigos.length}`);
  passa("andar pelas abas não mudou escolha nenhuma", JSON.stringify({ ...JSON.parse(await escolhas()), caraNova: false }) === JSON.stringify(antes));

  const lugar = () => js(`return JSON.stringify([...document.querySelectorAll(".conteudo, .conteudo [data-regiao], .cn-menu button, .cn-faixa button")].filter((e) => !e.closest(".cn-folha-da-ajuda")).map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }));`);
  const semAjuda = await lugar();
  await clicar("Ajuda desta tela");
  await ate("a ajuda", () => ha(".cn-folha-da-ajuda"));
  passa("a ajuda entra por cima, sem mexer em nada", (await lugar()) === semAjuda);
  await foto("6-ajuda");
  await clicar("Fechar a ajuda");
  passa("fechar devolve o foco ao ?", await js(`return document.activeElement?.getAttribute("aria-label") === "Ajuda desta tela";`));
  let semTexto = "";
  for (const nome of ["Agora", "Quadro", "Notas", "Mensagens", "Agentes", "Sessões", "Para continuar", "Envios", "Trabalho fora da main", "Relatório", "Ajustes"]) {
    await clicar(nome, ".cn-menu");
    await clicar("Ajuda desta tela");
    await ate(`a ajuda de ${nome}`, () => js(`return document.querySelector(".cn-folha-da-ajuda h2")?.textContent === arguments[0];`, nome));
    if ((await js(`return document.querySelector(".cn-folha-da-ajuda p").textContent.length;`)) < 40) semTexto += ` ${nome}`;
  }
  passa("o ? de cada tela do menu diz o que ela faz", !semTexto, semTexto);

  await clicar("Ajustes", ".cn-menu");
  await aba("Conta");
  passa("a chave de acesso não aparece na tela", !(await js(`return document.documentElement.outerHTML.includes(arguments[0]);`, chave)));
  await aba("Geral");
  await clicar("Cara nova");
  await ate("a janela de hoje", () => ha(".lateral"));
  passa("desligar devolve a página única e não mexe na sessão", shells() === processos && !(await ha(".aj-abas, .cn-ajuda, .cara")) && (await escolhas()) === JSON.stringify(antes));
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
