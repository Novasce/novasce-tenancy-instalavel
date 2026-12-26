// A prova do P3 no app de verdade, no Linux: abre o binário pelo WebKitWebDriver
// numa casa temporária e usa as Sessões como a pessoa usa. Precisa do
// `webkit2gtk-driver`, do binário de `npx tauri build --debug --no-bundle` e de
// uma tela (`xvfb-run -a`). Com CLI=claude ou CLI=codex, abre também a CLI de
// verdade que estiver no PATH, sem login.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" node scripts/linux/p3-app.mjs <pasta das fotos>
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const binario = join(raiz, "target/debug/novasce-tenancy");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "p3-fotos"));
const PORTA = Number(process.env.PORTA ?? 4455);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
mkdirSync(fotos, { recursive: true });

const env = { ...process.env, HOME: casa, XDG_DATA_HOME: join(casa, ".local/share"), SHELL: "/bin/bash", WEBKIT_DISABLE_DMABUF_RENDERER: "1", LIBGL_ALWAYS_SOFTWARE: "1", NO_AT_BRIDGE: "1", TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" };
// Nada de credencial de quem roda a prova chega às CLIs.
for (const k of Object.keys(env)) if (/^(ANTHROPIC|CLAUDE|OPENAI|CODEX)/.test(k)) delete env[k];

const git = (pasta, ...a) => execFileSync("git", a, { cwd: pasta, env: { ...env, GIT_AUTHOR_NAME: "Lia", GIT_AUTHOR_EMAIL: "lia@exemplo.invalid", GIT_COMMITTER_NAME: "Lia", GIT_COMMITTER_EMAIL: "lia@exemplo.invalid" } });
mkdirSync(join(casa, ".local/bin"), { recursive: true });
writeFileSync(join(casa, ".profile"), `PATH="$HOME/.local/bin:$PATH${process.env.CLI ? `:${process.env.CLI_PATH ?? dirname(execFileSync("which", [process.env.CLI], { encoding: "utf8" }).trim())}` : ""}"\nPS1="lia$ "\n`);
mkdirSync(join(casa, "Brain/continuar/a-continuar/2026-10-28 Ateliê - peça A"), { recursive: true });
writeFileSync(join(casa, "Brain/continuar/a-continuar/2026-10-28 Ateliê - peça A/LEIA.txt"), "ONDE PAROU\nFalta a segunda foto.\n\nMODELO E ESFORÇO PARA ABRIR\nClaude: Opus, esforço alto.\n");
writeFileSync(join(casa, "Brain/continuar/a-continuar/2026-10-28 Ateliê - peça A/prompt.txt"), "Siga a peça A.\n");
mkdirSync(join(casa, "Brain/repos/atelie-site"), { recursive: true });
git(join(casa, "Brain/repos/atelie-site"), "init", "-q", "-b", "main");
git(join(casa, "Brain/repos/atelie-site"), "commit", "-q", "--allow-empty", "-m", "Primeiro");
if (!process.env.CLI) {
  // Uma CLI de mentira, com a tela livre do caso CP-TEL-01.
  const tela = join(raiz, "casos-de-prova/tela/CP-TEL-01.txt");
  writeFileSync(join(casa, ".local/bin/claude"), `#!/bin/bash\ncase "$1" in --version) echo 9.9.9; exit;; --help) echo "--model --effort"; exit;; esac\nprintf '%s\\n' "$*" > "$HOME/pedido.txt"\ncat '${tela}'\nwhile :; do sleep 1; done\n`);
  chmodSync(join(casa, ".local/bin/claude"), 0o755);
}

const driver = spawn("WebKitWebDriver", [`--port=${PORTA}`], { env, stdio: "ignore" });
const resultados = [];
const passa = (nome, ok, extra = "") => {
  resultados.push(ok);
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
  const fim = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > fim) throw new Error(`não aconteceu: ${nome}`);
    await espera(100);
  }
};
const clicar = (rotulo) =>
  ate(`o botão ${rotulo}`, () => js(`const b = [...document.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim() === arguments[0] && !x.disabled); if (b) b.click(); return !!b;`, rotulo));
const textos = () => js(`return document.body.innerText;`);
const tela = () => js(`return [...document.querySelectorAll(".xterm-rows")].map((r) => [...r.children].map((l) => l.textContent.replace(/\\u00a0/g, " ").trimEnd()).join("\\n")).join("\\n---\\n");`);
const foto = async (nome) => writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64"));
async function digitar(texto) {
  const e = await http("POST", `/session/${s}/element`, { using: "css selector", value: ".xterm-helper-textarea" });
  await http("POST", `/session/${s}/element/${Object.values(e)[0]}/value`, { text: texto });
}
async function abrirApp() {
  const c = await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: binario, args: [] } } } });
  s = c.sessionId;
  await ate("a janela", () => js(`return !!document.querySelector(".janela, .estado-da-tela");`));
}
const processosDaMarca = () =>
  readdirSync("/proc").filter((p) => /^\d+$/.test(p)).filter((p) => {
    try {
      return readFileSync(`/proc/${p}/environ`, "latin1").includes(`HOME=${Buffer.from(casa).toString("latin1")}\0`) && readFileSync(`/proc/${p}/environ`, "latin1").includes("TENANCY_SESSAO=");
    } catch {
      return false;
    }
  });

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  await abrirApp();
  passa("abre com a mão de verdade", !(await textos()).includes("lia") && (await js(`return window.__TAURI_INTERNALS__.invoke("tipo_da_mao");`).catch(() => "")) !== "ensaio");
  await js(`localStorage.setItem("tenancy.escolhas", JSON.stringify({ modoAvancado: true, tema: "claro" })); location.reload();`);
  await espera(500);

  await clicar("Nova sessão");
  await ate("os repositórios", async () => (await textos()).includes("atelie-site"));
  await clicar("Abrir");
  await ate("o prompt do bash", async () => (await tela()).includes("lia$"));
  await digitar('echo "T=$(stty size) P=$PWD ação ❯ F-$((1+1))"\n');
  const saida = await ate("a resposta", async () => ((await tela()).includes("F-2") ? tela() : null));
  const [, linhas, colunas] = /T=(\d+) (\d+)/.exec(saida) ?? [];
  passa("o bash responde na pasta das notas, com acento", saida.includes(`${casa}/Brain ação ❯ F-2`) || saida.replace(/\n/g, "").includes("/Brain ação ❯ F-2"));
  passa("o terminal ocupa a janela", Number(colunas) > 80 && Number(linhas) > 24, `${colunas} x ${linhas}`);
  await foto("1-shell");

  await clicar("Ajustes");
  await clicar("Sessões");
  await espera(400);
  passa("voltar à página mostra o mesmo terminal", (await tela()).includes("F-2"));
  await digitar("echo VOLTOU-$((2+2))\n");
  await ate("o terminal vivo", async () => (await tela()).includes("VOLTOU-4"));
  // Sem gerenciador de janelas a janela não muda de tamanho aqui: quem muda a caixa do terminal é o dividir.
  await clicar("Dividir o painel");
  await ate("o segundo painel", async () => (await tela()).split("---").length === 2 && (await tela()).split("---")[1].includes("$"));
  await espera(400);
  await digitar("clear; echo D=$(stty size)\n");
  const menor = await ate("o tamanho novo", async () => /D=(\d+) (\d+)/.exec((await tela()).split("---")[0]));
  passa("a caixa menor vira menos colunas no programa", Number(menor[2]) < Number(colunas), `${menor[2]} x ${menor[1]}`);
  await foto("1b-dividido");

  // O despejo: a janela segue respondendo e o fim chega.
  const t0 = Date.now();
  await digitar("clear; seq 1 200000; echo ACABOU-$((3+3))\n");
  await ate("o fim do despejo", async () => (await tela()).includes("ACABOU-6"), 40_000);
  passa("200 mil linhas chegam ao fim sem travar", true, `${Date.now() - t0} ms`);

  await clicar("Nova sessão");
  await clicar(process.env.CLI === "codex" ? "ChatGPT" : "Claude");
  await espera(300);
  await foto("2-nova-sessao");
  await clicar("Abrir");
  if (process.env.CLI) {
    await espera(8000);
    passa(`${process.env.CLI} de verdade desenha a tela`, (await tela()).trim().length > 40);
    await foto(`3-${process.env.CLI}-de-verdade`);
  } else {
    await ate("a CLI livre", async () => (await js(`return [...document.querySelectorAll("[data-sessao]")].length;`)) === 2 && (await tela()).includes("❯"));
    await foto("3-claude");
  }
  await clicar("Fechar a sessão");
  await ate("a faixa", async () => (await textos()).includes("Encerrar o"));
  passa("fechar pergunta e diz da passagem", (await textos()).includes("Para continuar: nada novo."));
  await foto("4-encerrar");
  await clicar("encerrar");
  await ate("a sessão encerrada", async () => (await textos()).includes("Abrir de novo"));

  await clicar("Para continuar");
  await ate("a pasta", async () => (await textos()).includes("Falta a segunda foto."));
  await foto("5-para-continuar");
  if (!process.env.CLI) {
    await clicar("Abrir…");
    await clicar("Abrir");
    await ate("a sessão com o prompt", () => existsSync(join(casa, "pedido.txt")) && readFileSync(join(casa, "pedido.txt"), "utf8").includes("Siga a peça A."));
    const pedido = readFileSync(join(casa, "pedido.txt"), "utf8");
    passa("Para continuar abre com modelo, esforço e o prompt inteiro", pedido.startsWith("--model opus --effort high (O Tenancy já moveu"), pedido.split("\n")[0].slice(0, 60));
    passa("a pasta foi para continuados", existsSync(join(casa, "Brain/continuar/continuados/2026-10-28 Ateliê - peça A/prompt.txt")));
  }

  // Recarregar a tela: as sessões da tela antiga não seguem sem dona.
  await espera(500);
  const antes = processosDaMarca().length;
  await js(`location.reload();`);
  await ate("a tela nova", async () => js(`return !!document.querySelector(".janela");`).catch(() => false));
  await espera(2500);
  const depois = processosDaMarca().length;
  passa("recarregar não deixa sessão solta", antes >= 1 && depois <= 1, `${antes} antes, ${depois} depois (o shell que volta)`);
  await clicar("Sessões");
  await digitar("echo NOVO-$((4+4))\n").catch(() => {});
  passa("o shell que voltou está vivo e à vista", await ate("o shell", async () => (await tela()).includes("NOVO-8"), 5000).catch(() => false));
  await http("DELETE", `/session/${s}`);
  await espera(1500);
  passa("fechar o app leva as sessões", processosDaMarca().length === 0, `${processosDaMarca().length} de pé`);

  await abrirApp();
  await clicar("Sessões");
  const lista = await js(`return [...document.querySelectorAll("[data-sessao]")].map((l) => l.innerText.replace(/\\s+/g, " "));`);
  passa("as sessões voltam do banco", lista.length >= 2, lista.join(" | "));
  await http("DELETE", `/session/${s}`);
} catch (e) {
  passa("o roteiro foi até o fim", false, String(e));
  await foto("falha").catch(() => {});
  console.log(await tela().catch(() => ""));
} finally {
  driver.kill();
  await espera(500);
  rmSync(casa, { recursive: true, force: true });
}
process.exit(resultados.every(Boolean) ? 0 : 1);
