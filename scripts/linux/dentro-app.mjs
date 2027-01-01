// A prova de dentro da sessão no app de verdade, no Linux: a mesma sessão lida no terminal
// e só nas falas, nas duas caras, sem perder linha; o jeito que só muda no clique; e o que a
// sessão deixou. CLI de mentira, casa temporária, nenhuma conta.
// Precisa do mesmo que o `p3-app.mjs`; num computador em uso, dentro de um `dbus-run-session`.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/dentro-app.mjs <pasta das fotos>
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "dentro-fotos"));
const PORTA = Number(process.env.PORTA ?? 4461);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
const repo = join(casa, "Brain/repos/atelie-site");
mkdirSync(fotos, { recursive: true });
mkdirSync(join(casa, ".local/bin"), { recursive: true });
mkdirSync(repo, { recursive: true });
for (const f of ["envios/a-enviar/2026-12-30 Bia - o papel", "continuar/a-continuar/2026-12-30 Loja - a vitrine"]) {
  mkdirSync(join(casa, "Brain", f), { recursive: true });
  writeFileSync(join(casa, "Brain", f, "LEIA.txt"), "ONDE PAROU\nExemplo.\n");
}

const env = { ...process.env, HOME: casa, XDG_DATA_HOME: join(casa, ".local/share"), SHELL: "/bin/bash", WEBKIT_DISABLE_DMABUF_RENDERER: "1", LIBGL_ALWAYS_SOFTWARE: "1", NO_AT_BRIDGE: "1", TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" };
for (const k of Object.keys(env)) if (/^(ANTHROPIC|CLAUDE|OPENAI|CODEX|TENANCY)/.test(k)) delete env[k];
const git = (...a) => execFileSync("git", a, { cwd: repo, env: { ...env, GIT_AUTHOR_NAME: "Lia", GIT_AUTHOR_EMAIL: "lia@exemplo.invalid", GIT_COMMITTER_NAME: "Lia", GIT_COMMITTER_EMAIL: "lia@exemplo.invalid" } });
git("init", "-q", "-b", "main");
git("commit", "-q", "--allow-empty", "-m", "Primeiro");
writeFileSync(join(repo, "velho.html"), "<p>já estava</p>\n");
writeFileSync(join(casa, ".profile"), 'PATH="$HOME/.local/bin:$PATH"\nPS1="lia$ "\n');
symlinkSync(join(raiz, "scripts/linux/conversa-de-mentira.mjs"), join(casa, ".local/bin/claude"));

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
  ate(`o botão ${rotulo}`, () => js(`const b = [...document.querySelectorAll(arguments[1] + " button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim() === arguments[0] && !x.disabled); if (b) b.click(); return !!b;`, rotulo, onde));
/** O botão leva o número junto do nome: vai pela posição. */
const abrirFolha = () => ate("o botão Desta sessão", () => js(`const b = document.querySelector(".vista[aria-expanded=false]"); if (b) b.click(); return !!b;`));
const tela = () => js(`return [...document.querySelectorAll(".xterm-rows")].map((r) => [...r.children].map((l) => l.textContent.replace(/\\u00a0/g, " ").trimEnd()).join("\\n")).join("\\n---\\n");`);
const texto = (seletor) => js(`return document.querySelector(arguments[0])?.textContent ?? "";`, seletor);
const foto = async (nome) => writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64"));
async function digitar(t) {
  const e = await http("POST", `/session/${s}/element`, { using: "css selector", value: ".xterm-helper-textarea" });
  await http("POST", `/session/${s}/element/${Object.values(e)[0]}/value`, { text: t });
}
const linhasDe = (nome) => (existsSync(join(casa, nome)) ? readFileSync(join(casa, nome), "utf8").split("\n").filter(Boolean) : []);
const semEspaco = (t) => t.replace(/[\s⏺●❯>]/g, "");
/** Abre tudo o que está recolhido e devolve o texto da vista das falas. */
const falasInteiras = async () => {
  await js(`document.querySelectorAll('.recolhido button[aria-expanded=false]').forEach((b) => b.click());`);
  await espera(300);
  return js(`return [...document.querySelectorAll("[data-trecho]")].map((x) => x.matches(".recolhido") ? x.querySelector("pre").textContent : x.textContent).join("\\n");`);
};
const pedir = async (t) => {
  await digitar(`${t}\n`);
  await ate("o pedido na conversa", () => linhasDe("conversa.txt").some((l) => l.includes(t.slice(0, 20))));
};
const terminou = (n) => ate(`a página ${n} pronta`, () => linhasDe("conversa.txt").some((l) => l.includes(`A página ${n} está pronta`)));

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: join(raiz, "target/debug/novasce-tenancy"), args: [] } } } })).sessionId;
  await ate("a janela", () => ha(".janela"));
  await js(`localStorage.setItem("tenancy.escolhas", JSON.stringify({ modoAvancado: true, tema: "claro" })); location.reload();`);
  await espera(500);

  // Na cara de hoje: a sessão como sempre foi.
  const abrirClaude = async () => {
    await clicar("Nova sessão");
    await ate("os repositórios", () => js(`return document.body.innerText.includes("atelie-site");`));
    await js(`[...document.querySelectorAll(".folha-nova button, .folha-nova [role=option], .folha-nova label")].find((b) => b.textContent.includes("atelie-site"))?.click();`);
    await clicar("Claude");
    await clicar("Abrir");
    // A pasta tem outra sessão: a folha pode perguntar pelo worktree. Aqui é a mesma pasta.
    await espera(300);
    await js(`[...document.querySelectorAll("button")].find((b) => /mesma pasta/i.test(b.textContent))?.click();`);
    await ate("a CLI", async () => (await tela()).includes("? for shortcuts"));
  };
  await abrirClaude();
  await pedir("Monte a página do ateliê");
  await ate("a licença", () => linhasDe("licencas.txt").length === 1);
  passa("no modo de fábrica a CLI pergunta antes de mudar um arquivo", !existsSync(join(repo, "pagina-1.html")));
  // O cartão de Quem espera da cara de hoje: nada do que a cara nova traz pode mexer nele.
  await ate("o cartão de Quem espera", () => ha(".cartao-espera .fala"), 8000);
  const cartao = await js(`const c = document.querySelector(".cartao-espera"), f = c.querySelector(".fala"), com = c.getBoundingClientRect().height; f.style.margin = "0"; const sem = c.getBoundingClientRect().height; f.style.margin = ""; return { com, sem };`);
  passa("com a cara nova desligada, o cartão de Quem espera não cresce", cartao.com === cartao.sem, `${cartao.com} px, ${cartao.com - cartao.sem} px a mais`);
  await digitar("1");
  await terminou(1);
  passa("na cara de hoje não há nada da nova", !(await ha(".cabeca-de-dentro, .jeito, .so-as-falas, .cara")));
  await espera(400);
  await foto("1-hoje-terminal");

  // A mesma sessão, com a cara nova ligada em cima dela.
  await clicar("Ajustes");
  await clicar("Cara nova");
  await ate("a janela nova", () => ha(".cn-menu"));
  await clicar("Sessões", ".cn-menu");
  await ate("a cabeça nova", () => ha(".cabeca-de-dentro"));
  await espera(600);
  passa("a mesma sessão segue na cara nova", (await tela()).includes("A página 1 está pronta"));
  await ate("o jeito lido", async () => (await js(`return document.querySelector("[data-jeito]")?.dataset.jeito;`)) === "antes", 6000);
  passa("o app lê Pergunta antes no rodapé da CLI", true);
  await abrirFolha();
  await ate("a frase", async () => (await texto(".folha-da-sessao")).includes("não dá para separar"));
  passa("aberta antes da cara nova, a folha diz que não dá para separar", true);
  await clicar("Fechar", ".folha-da-sessao");
  await foto("2-nova-terminal");

  const noTerminal = await tela();
  const tamanhos = linhasDe("tamanhos.txt").length;
  await clicar("Ver só as falas");
  await ate("as falas", () => ha("[data-trecho=fala]"));
  await espera(300);
  await foto("3-so-as-falas");
  passa("as etapas viram uma linha", (await js(`return [...document.querySelectorAll("[data-trecho=etapas] .uma-linha")].map((x) => x.textContent).join(" | ");`)) === "3 etapas e 1 arquivo mudado");
  const conversa = linhasDe("conversa.txt");
  const visto = semEspaco(await falasInteiras());
  const faltam = conversa.filter((l) => !visto.includes(semEspaco(l)));
  passa("nas falas está cada linha que a sessão escreveu", conversa.length > 12 && faltam.length === 0, `${conversa.length - faltam.length} de ${conversa.length} linhas`);
  await clicar("Voltar ao terminal");
  await espera(400);
  passa("de volta, o terminal é o mesmo, e a CLI não mudou de tamanho", (await tela()) === noTerminal && linhasDe("tamanhos.txt").length === tamanhos);

  // O jeito: nada até aqui apertou a tecla; o clique aperta uma vez e a CLI confirma.
  passa("abrir, trabalhar, trocar de cara e de vista não mexem no jeito", linhasDe("teclas.txt").length === 0);
  await pedir("Monte a segunda página");
  await ate("a segunda licença", () => linhasDe("licencas.txt").length === 2);
  passa("o que perguntava antes da cara nova continua perguntando", !existsSync(join(repo, "pagina-2.html")));
  await clicar("Ver só as falas");
  await ate("o pedido nas falas", () => ha("[data-trecho=pedido]"));
  // Os botões se apagam na leitura seguinte (2 s). Antes dela, quem segura é a releitura no clique.
  await js(`document.querySelectorAll(".jeito button")[1].click();`);
  await espera(300);
  passa("clicar com o pedido na tela não manda tecla nenhuma", linhasDe("teclas.txt").length === 0 && !existsSync(join(repo, "pagina-2.html")));
  await ate("os botões apagados", () => js(`return [...document.querySelectorAll(".jeito button")].every((b) => b.disabled);`), 5000);
  passa("com o pedido na tela, os botões do jeito esperam", true);
  await foto("4-pedido-nas-falas");
  await clicar("Voltar ao terminal");
  await digitar("1");
  await terminou(2);
  await clicar("Segue sozinha");
  await ate("a confirmação", async () => (await js(`return document.querySelector("[data-jeito]")?.dataset.jeito;`)) === "segue");
  passa("Segue sozinha é um clique e uma tecla, confirmada pela CLI", linhasDe("teclas.txt").length === 1);
  await foto("5-segue-sozinha");
  await pedir("Monte a terceira página");
  await terminou(3);
  passa("no jeito novo ela muda o arquivo sem perguntar", linhasDe("licencas.txt").length === 2 && existsSync(join(repo, "pagina-3.html")));
  await clicar("Pergunta antes");
  await ate("a volta", async () => (await js(`return document.querySelector("[data-jeito]")?.dataset.jeito;`)) === "antes");
  passa("Pergunta antes dá a volta pelos modos da CLI até ela confirmar", linhasDe("teclas.txt").length === 3);
  await clicar("Segue sozinha");
  await ate("segue", async () => (await js(`return document.querySelector("[data-jeito]")?.dataset.jeito;`)) === "segue");

  // O rodapé que o app não reconhece, o que muda no meio e o que some de vez.
  const jeito = () => js(`return document.querySelector("[data-jeito]")?.dataset.jeito ?? null;`);
  const modo = () => readFileSync(join(casa, "modo.txt"), "utf8");
  const rodape = (qual) => writeFileSync(join(casa, "rodape.txt"), qual);
  const recado = () => texto("[data-regiao=recado]");
  const livres = () => ate("os botões do jeito", () => js(`return [...document.querySelectorAll(".jeito button")].every((b) => !b.disabled);`));
  let antes = linhasDe("teclas.txt").length;
  const apertos = () => linhasDe("teclas.txt").length - antes;
  rodape("linha própria");
  await espera(400);
  await clicar("Pergunta antes");
  await ate("o recado", async () => (await recado()).includes("não se confirmou"));
  passa("o modo que pergunta não aparece no rodapé: dá a volta inteira e para no de partida", apertos() === 5 && modo() === "segue" && (await recado()).includes("A sessão está em: Segue sozinha."), `${apertos()} teclas, ${modo()}`);
  await foto("5b-a-volta");
  rodape("some");
  await livres();
  antes = linhasDe("teclas.txt").length;
  await clicar("Pergunta antes");
  await ate("o outro recado", async () => (await recado()).includes("deixou de mostrar o jeito"));
  passa("o rodapé some no meio: para em Só planeja e diz que perdeu o jeito de vista", apertos() === 1 && modo() === "planeja" && (await recado()).includes("Só planeja"), `${apertos()} teclas, ${modo()}`);
  await foto("5c-perdeu-de-vista");
  rodape("");
  await ate("só planeja à vista", async () => (await jeito()) === "so-planeja", 6000);
  await livres();
  await clicar("Pergunta antes");
  await ate("pergunta antes", async () => (await jeito()) === "antes");
  rodape("linha própria");
  await ate("o jeito desconhecido", async () => (await jeito()) === null, 6000);
  await livres();
  antes = linhasDe("teclas.txt").length;
  await clicar("Segue sozinha");
  await ate("o recado do que fazer", async () => (await recado()).includes("não reconhece o jeito"));
  passa("sem reconhecer o modo, o clique não manda tecla nenhuma e diz o que fazer", apertos() === 0 && modo() === "pergunta" && (await recado()).includes("Shift+Tab"));
  await foto("5d-nao-reconhece");
  rodape("");
  await ate("pergunta antes à vista", async () => (await jeito()) === "antes", 6000);
  await clicar("Segue sozinha");
  await ate("segue", async () => (await jeito()) === "segue");

  // Fechar e abrir de novo: o jeito mais solto não volta com ela.
  await clicar("Fechar a sessão");
  await clicar("encerrar");
  await clicar("Abrir de novo");
  await ate("a CLI de novo", async () => (await tela()).includes("? for shortcuts") && linhasDe("argumentos.txt").length === 2);
  await ate("o jeito de fábrica", async () => (await js(`return document.querySelector("[data-jeito]")?.dataset.jeito;`)) === "antes", 6000);
  passa("reaberta, a sessão volta a perguntar, e a CLI sobe sem opção de licença", !linhasDe("argumentos.txt").join(" ").includes("permission"), linhasDe("argumentos.txt").join(" | "));

  // O que ela deixou, agora com a foto de antes tirada pela cara nova.
  writeFileSync(join(casa, "conversa.txt"), "");
  await pedir("Monte a página outra vez");
  await ate("a terceira licença", () => linhasDe("licencas.txt").length === 3);
  await digitar("1");
  await terminou(1);
  await pedir("Monte a página nova");
  await ate("a quarta licença", () => linhasDe("licencas.txt").length === 4);
  await digitar("1");
  await terminou(2);
  await pedir("Monte mais uma página");
  await ate("a quinta licença", () => linhasDe("licencas.txt").length === 5);
  await digitar("1");
  await terminou(3);
  await pedir("Monte a página que falta");
  await ate("a sexta licença", () => linhasDe("licencas.txt").length === 6);
  await digitar("1");
  await terminou(4);
  await abrirFolha();
  await ate("os três grupos", () => js(`return document.querySelectorAll(".grupo-da-folha").length === 3;`));
  const itens = await js(`return [...document.querySelectorAll(".grupo-da-folha li .uma-linha")].map((x) => x.textContent);`);
  passa("a folha mostra só o que apareceu depois de abrir", itens.join(" | ") === "2026-12-31 Ana Luz - a página 4 | pagina-4.html | 2026-12-31 Ateliê - a página 4", itens.join(" | "));
  await foto("6-desta-sessao");
  // Copiar pede um clique de verdade: o do script o sistema recusa.
  const copiar = Object.values(await http("POST", `/session/${s}/element`, { using: "css selector", value: ".copiar-a-ultima" }))[0];
  await http("POST", `/session/${s}/element/${copiar}/click`, {});
  await ate("o recado", () => js(`return document.body.innerText.includes("A última resposta foi copiada.");`));
  passa("copiar a última resposta avisa que copiou", true);
  await clicar("Abrir: 2026-12-31 Ana Luz - a página 4");
  await ate("os Envios", () => ha("[data-pagina=envios]"));
  passa("Abrir leva à página dos Envios", true);

  // De volta à cara de hoje, com a sessão viva.
  await clicar("Ajustes");
  await clicar("Cara nova");
  await ate("a janela de hoje", () => ha(".lateral"));
  await clicar("Sessões");
  await espera(400);
  passa("desligada, a sessão volta à tela de hoje, viva", (await tela()).includes("A página 4 está pronta") && !(await ha(".cara, .so-as-falas, .cabeca-de-dentro")));
  await http("DELETE", `/session/${s}`);
} catch (e) {
  passa("a prova correu até o fim", false, e.message);
  await foto("falha").catch(() => {});
  console.log(await tela().catch(() => ""));
} finally {
  driver.kill();
  await espera(300);
  rmSync(casa, { recursive: true, force: true });
}
console.log(`${resultados.filter(Boolean).length} de ${resultados.length}`);
process.exit(resultados.every(Boolean) ? 0 : 1);
