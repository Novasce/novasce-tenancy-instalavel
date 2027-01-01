// A prova do jeito no app de verdade, no Linux: com linha de status própria e ciclos de 3, 4 e 5
// modos, o clique em "Pergunta antes" nunca termina num modo mais solto do que o de partida. E o
// cartão de Quem espera com a cara nova desligada, medido: a altura tem de ser a de sempre.
// CLI de mentira, casa temporária, nenhuma conta.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/jeito-app.mjs <pasta das fotos>
//
// BINARIO troca o app (para medir o cartão noutra versão) e SO_O_CARTAO=1 para na medida dele.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "jeito-fotos"));
const binario = process.env.BINARIO ?? join(raiz, "target/debug/novasce-tenancy");
const PORTA = Number(process.env.PORTA ?? 4463);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
const repo = join(casa, "Brain/repos/atelie-site");
mkdirSync(fotos, { recursive: true });
mkdirSync(join(casa, ".local/bin"), { recursive: true });
mkdirSync(repo, { recursive: true });

const env = { ...process.env, HOME: casa, XDG_DATA_HOME: join(casa, ".local/share"), SHELL: "/bin/bash", WEBKIT_DISABLE_DMABUF_RENDERER: "1", LIBGL_ALWAYS_SOFTWARE: "1", NO_AT_BRIDGE: "1", TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" };
for (const k of Object.keys(env)) if (/^(ANTHROPIC|CLAUDE|OPENAI|CODEX|TENANCY)/.test(k)) delete env[k];
const git = (...a) => execFileSync("git", a, { cwd: repo, env: { ...env, GIT_AUTHOR_NAME: "Lia", GIT_AUTHOR_EMAIL: "lia@exemplo.invalid", GIT_COMMITTER_NAME: "Lia", GIT_COMMITTER_EMAIL: "lia@exemplo.invalid" } });
git("init", "-q", "-b", "main");
git("commit", "-q", "--allow-empty", "-m", "Primeiro");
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
const tela = () => js(`return [...document.querySelectorAll(".xterm-rows")].map((r) => [...r.children].map((l) => l.textContent.replace(/\\u00a0/g, " ").trimEnd()).join("\\n")).join("\\n---\\n");`);
const foto = async (nome) => writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64"));
async function digitar(t) {
  const e = await http("POST", `/session/${s}/element`, { using: "css selector", value: ".xterm-helper-textarea" });
  await http("POST", `/session/${s}/element/${Object.values(e)[0]}/value`, { text: t });
}
const linhasDe = (nome) => (existsSync(join(casa, nome)) ? readFileSync(join(casa, nome), "utf8").split("\n").filter(Boolean) : []);
const modo = () => readFileSync(join(casa, "modo.txt"), "utf8");
const recado = () => js(`return document.querySelector("[data-regiao=recado]")?.textContent ?? "";`);
let abertas = 0;
async function abrirClaude(modos) {
  if (modos) writeFileSync(join(casa, "modos.json"), JSON.stringify(modos));
  await clicar("Nova sessão");
  await ate("os repositórios", () => js(`return document.body.innerText.includes("atelie-site");`));
  await js(`[...document.querySelectorAll(".folha-nova button, .folha-nova [role=option], .folha-nova label")].find((b) => b.textContent.includes("atelie-site"))?.click();`);
  await clicar("Claude");
  await clicar("Abrir");
  await espera(300);
  await js(`[...document.querySelectorAll("button")].find((b) => /mesma pasta/i.test(b.textContent))?.click();`);
  abertas += 1;
  await ate("a CLI", async () => linhasDe("argumentos.txt").length === abertas && (await tela()).includes("Claude Code de mentira"));
}

const FOLGA = { antes: 0, "so-planeja": 0, segue: 1, auto: 2, "nunca-pergunta": 3 };
const TRES = ["antes", "segue", "so-planeja"];
const QUATRO = [...TRES, "auto"];
const CINCO = [...TRES, "nunca-pergunta", "auto"];
/** As três primeiras são as da conferência. `teclas` é o que a CLI recebeu. */
const CASOS = [
  { ciclo: TRES, partida: "antes", teclas: 0, fim: "antes" },
  { ciclo: QUATRO, partida: "segue", teclas: 3, fim: "antes" },
  { ciclo: CINCO, partida: "antes", teclas: 0, fim: "antes" },
  { ciclo: CINCO, partida: "segue", teclas: 4, fim: "antes" },
  { ciclo: CINCO, partida: "so-planeja", teclas: 3, fim: "antes" },
];

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: binario, args: [] } } } })).sessionId;
  await ate("a janela", () => ha(".janela"));
  await js(`localStorage.setItem("tenancy.escolhas", JSON.stringify({ modoAvancado: true, tema: "claro" })); location.reload();`);
  await espera(500);

  // Na cara de hoje: uma sessão que pede licença vira cartão em Quem espera.
  await abrirClaude();
  await digitar("Monte a página do ateliê\n");
  await ate("a licença", () => linhasDe("licencas.txt").length === 1);
  await ate("o cartão", () => ha(".cartao-espera"));
  await espera(300);
  // A altura muda com as letras da máquina; o que não pode haver é margem a mais na frase do cartão.
  const altura = await js(`const c = document.querySelector(".cartao-espera"), f = c.querySelector(".fala"), com = c.getBoundingClientRect().height; f.style.margin = "0"; const sem = c.getBoundingClientRect().height; f.style.margin = ""; return { com, sem };`);
  passa("com a cara nova desligada, o cartão de Quem espera tem a altura de sempre", altura.com === altura.sem, `${altura.com} px, ${altura.com - altura.sem} a mais`);
  await foto("1-hoje-quem-espera");

  if (!process.env.SO_O_CARTAO) {
    await digitar("3");
    await clicar("Ajustes");
    await clicar("Cara nova");
    await ate("a janela nova", () => ha(".cn-menu"));
    for (const [n, c] of CASOS.entries()) {
      const nome = `${c.ciclo.length} modos, partida ${c.partida}`;
      await abrirClaude({ ciclo: c.ciclo, partida: c.partida, status: true });
      await ate("os botões livres", () => js(`return [...document.querySelectorAll(".jeito button")].some((b) => !b.disabled);`));
      // O recado de falha fica até "Entendi": o da sessão anterior não pode valer por este.
      if (await recado()) await clicar("Entendi");
      await ate("o recado de antes fechado", async () => !(await recado()));
      const antes = linhasDe("teclas.txt").length;
      await clicar("Pergunta antes");
      const texto = await ate("o recado", async () => /não troca|parou de mostrar|não se confirmou|agora pergunta/.test(await recado()) && (await recado()));
      await espera(500);
      const teclas = linhasDe("teclas.txt").length - antes;
      passa(`${nome}: parou em ${modo()}, ${teclas} teclas`, FOLGA[modo()] <= FOLGA[c.partida] && modo() === c.fim && teclas === c.teclas);
      passa(`${nome}: a tela diz o que houve`, (c.teclas ? /parou de mostrar/ : /não troca/).test(texto), texto);
      if (n === 0 || n === 3) await foto(n ? "3-a-marca-sumiu" : "2-sem-ler-o-jeito");
    }
  }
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
