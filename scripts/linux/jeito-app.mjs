// A prova do jeito no app de verdade, no Linux: com ciclos de 3, 4 e 5 modos, o clique em "Pergunta
// antes" só manda tecla quando dá para confirmar, e para quando a CLI deixa de escrever o modo; sem
// como confirmar, os botões nascem apagados; e o que se digita numa troca que falha não é enviado. E o
// cartão de Quem espera com a cara nova desligada, medido: a altura tem de ser a de sempre.
// CLI de mentira, casa temporária, nenhuma conta.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/jeito-app.mjs <pasta das fotos>
//
// BINARIO troca o app (para medir o cartão noutra versão) e SO_O_CARTAO=1 para na medida dele.
// SO_OS_CASOS=0,1 corre só esses casos do jeito, para dividir a prova em partes.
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
  if (modos) writeFileSync(join(casa, "modos.json"), JSON.stringify({ ...modos, ...modos.cli }));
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

const TRES = ["antes", "segue", "so-planeja"];
const QUATRO = [...TRES, "auto"];
const CINCO = [...TRES, "nunca-pergunta", "auto"];
const ANTIGA = { versao: "2.1.202 (Claude Code)" };
/** Desde a 2.1.203, a marca também no modo que pergunta. */
const NOVA = { versao: "2.1.203 (Claude Code)", diz: true };
/**
 * `teclas` é o que a CLI recebeu. Com `status`, a linha de status da pessoa, que na CLI antiga esconde
 * o modo que pergunta. Com `apagados`, os botões não chegam a valer, e a frase ao lado é a da tela.
 * `digita` vai logo depois do clique: nunca com o Enter, a não ser que a troca dê certo.
 */
const CASOS = [
  { ciclo: TRES, partida: "antes", status: true, cli: ANTIGA, apagados: /^Ela não diz o jeito\. Use Shift\+Tab no terminal/, foto: "2-sem-ler-o-jeito" },
  { ciclo: QUATRO, partida: "segue", status: true, cli: ANTIGA, apagados: /Aqui a troca não se confirma/, foto: "3-segue-sem-confirmar" },
  { ciclo: CINCO, partida: "auto", status: true, cli: ANTIGA, apagados: /^A IA decide\. Aqui a troca não se confirma/, foto: "4-a-ia-decide-sem-confirmar" },
  // O nome de modo mais comprido é onde a frase teria menos lugar.
  { ciclo: CINCO, partida: "nunca-pergunta", status: true, cli: ANTIGA, apagados: /^Não pergunta nada\. Aqui a troca não se confirma/, foto: "4-nao-pergunta-nada-sem-confirmar" },
  { ciclo: CINCO, partida: "auto", status: "⏸ manual mode on", cli: NOVA, apagados: /Aqui a troca não se confirma/ },
  { ciclo: CINCO, partida: "segue", status: true, cli: NOVA, apagados: /Aqui a troca não se confirma/ },
  // A CLI que diz todos os modos devolve o botão a quem tem linha de status.
  { ciclo: TRES, partida: "antes", status: true, cli: NOVA, teclas: 0, fim: "antes", jaEsta: true },
  { ciclo: QUATRO, partida: "auto", status: true, cli: NOVA, teclas: 1, fim: "antes", diz: /agora pergunta antes/, foto: "5-com-linha-de-status-confirmado" },
  { ciclo: CINCO, partida: "nunca-pergunta", status: "modo: accept edits on", cli: NOVA, teclas: 2, fim: "antes", diz: /agora pergunta antes/ },
  { ciclo: CINCO, partida: "auto", status: true, cli: NOVA, calaEm: 1, teclas: 1, fim: "antes", diz: /parou de mostrar/ },
  // O que se digita no meio: com a troca feita, vai inteiro; com ela falha, não vai, e fica à vista.
  { ciclo: CINCO, partida: "segue", digita: "apague tudo\n", teclas: 4, fim: "antes", diz: /agora pergunta antes/, enviado: true },
  { ciclo: CINCO, partida: "segue", calaEm: 2, digita: "apague tudo\n", teclas: 2, fim: "nunca-pergunta", diz: /não foi enviado: está acima do terminal/, enviado: false, foto: "6-o-que-nao-foi-enviado" },
  { ciclo: CINCO, partida: "segue", teclas: 4, fim: "antes", diz: /agora pergunta antes/ },
  { ciclo: CINCO, partida: "segue", calaEm: 1, teclas: 1, fim: "so-planeja", diz: /parou de mostrar/ },
  // Calou num modo solto e voltou a escrever: a volta se completa sozinha.
  { ciclo: CINCO, partida: "segue", calaEm: 2, voltaEm: 9_000, teclas: 4, fim: "antes", diz: /parou de mostrar/ },
  // Calou de vez num modo solto: não há o que ler, nenhuma tecla a mais sai, e o recado avisa.
  { ciclo: CINCO, partida: "segue", calaEm: 2, teclas: 2, fim: "nunca-pergunta", diz: /Ela pode estar num modo que não pergunta/, foto: "7-a-marca-sumiu" },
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
    const so = process.env.SO_OS_CASOS?.split(",").map(Number);
    for (const [n, c] of CASOS.entries()) {
      if (so && !so.includes(n)) continue;
      const nome = `caso ${n}, ${c.ciclo.length} modos, partida ${c.partida}${c.status ? `, com linha de status${c.status === true ? "" : ` "${c.status}"`}` : ""}${c.cli ? `, CLI ${c.cli.versao.split(" ")[0]}` : ""}${c.digita ? ", digitando" : ""}${c.calaEm ? `, calada na tecla ${c.calaEm}${c.voltaEm ? " e de volta" : ""}` : ""}`;
      await abrirClaude(c);
      const antes = linhasDe("teclas.txt").length;
      const botoes = () => js(`return { jeito: document.querySelector(".jeito")?.dataset.jeito ?? null, ao: document.querySelector(".outro-jeito")?.textContent, livres: [...document.querySelectorAll(".jeito button")].filter((b) => !b.disabled).length };`);
      if (c.apagados) {
        const b = await ate("o porquê ao lado", async () => ((v) => c.apagados.test(v.ao) && v)(await botoes()));
        // Com a sessão parada e a caixa vazia, continuam apagados, e o clique não manda nada.
        await js(`document.querySelectorAll(".jeito button").forEach((x) => x.click());`);
        await espera(2_500);
        const depois = await botoes();
        passa(`${nome}: os botões nascem apagados, e nenhuma tecla sai`, b.livres === 0 && depois.livres === 0 && linhasDe("teclas.txt").length === antes && modo() === c.partida, b.ao);
        if (c.foto) await foto(c.foto);
        // Nas duas larguras a frase cabe inteira ao lado dos botões: nada cortado, nem na altura.
        for (const largura of [1264, 1024]) {
          await http("POST", `/session/${s}/window/rect`, { width: largura, height: 728 });
          await espera(400);
          const o = await js(`const o = document.querySelector(".outro-jeito"), c = o.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(o); const t = [...r.getClientRects()].filter((x) => x.width); return { largura: innerWidth, alto: Math.min(...t.map((x) => x.top)) - c.top, baixo: c.bottom - Math.max(...t.map((x) => x.bottom)), direita: c.right - Math.max(...t.map((x) => x.right)), linha: document.querySelector(".linha-das-vistas").getBoundingClientRect().height };`);
          passa(`${nome}: em ${o.largura} px, a frase cabe inteira`, o.largura === largura && o.alto >= -1 && o.baixo >= -1 && o.direita >= -0.5, `linha de ${o.linha} px`);
        }
        if (c.foto) await foto(`${c.foto}-1024`);
        await http("POST", `/session/${s}/window/rect`, { width: 1264, height: 728 });
        continue;
      }
      await ate("os botões livres", () => js(`return [...document.querySelectorAll(".jeito button")].some((b) => !b.disabled);`));
      // O recado de falha fica até "Entendi": o da sessão anterior não pode valer por este.
      // O de sucesso não tem botão e some sozinho.
      if ((await recado()).includes("Entendi")) await clicar("Entendi");
      await ate("o recado de antes fechado", async () => !(await recado()));
      if (c.jaEsta) {
        const b = await botoes();
        passa(`${nome}: diz que pergunta antes, com os botões livres`, b.jeito === "antes" && b.livres === 2 && linhasDe("teclas.txt").length === antes);
        continue;
      }
      const conversa = linhasDe("conversa.txt").length;
      await clicar("Pergunta antes");
      if (c.digita) await digitar(c.digita);
      const texto = await ate("o recado", async () => /não troca|parou de mostrar|não se confirmou|agora pergunta/.test(await recado()) && (await recado()), 30_000);
      if (c.voltaEm) await ate("a volta se completar", () => modo() === c.fim, 20_000);
      await espera(c.calaEm ? 2_500 : 500);
      const teclas = linhasDe("teclas.txt").length - antes;
      passa(`${nome}: parou em ${modo()}, ${teclas} teclas`, modo() === c.fim && teclas === c.teclas);
      passa(`${nome}: a tela diz o que houve`, c.diz.test(texto), texto);
      if (c.digita) {
        const pedido = linhasDe("conversa.txt").slice(conversa).some((l) => l.includes("apague tudo"));
        const aVista = await js(`return document.querySelector("[data-regiao=nao-enviado] .texto-da-faixa")?.textContent ?? null;`);
        passa(`${nome}: o que se digitou ${c.enviado ? "foi enviado, já no modo pedido" : "não foi enviado, e está à vista"}`, pedido === c.enviado && aVista === (c.enviado ? null : c.digita.trim()));
      }
      if (c.foto) await foto(c.foto);
      if (c.enviado === false) {
        await clicar("pôr na caixa");
        await ate("o texto na caixa", async () => (await tela()).includes("❯ apague tudo"));
        passa(`${nome}: pôr na caixa não envia`, !linhasDe("conversa.txt").slice(conversa).some((l) => l.includes("apague tudo")) && !(await ha("[data-regiao=nao-enviado]")));
      }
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
