// A prova das Notas no app de verdade, no Linux: o binário aberto pelo WebKitWebDriver numa
// casa temporária, com um brain inventado de milhares de notas. Precisa do mesmo que o
// `p3-app.mjs`. Com CASA_EM=<pasta num disco pequeno> prova também o disco cheio; como root,
// a parte da permissão não vale (o root passa por ela). Com `CARA=nova`, a mesma prova corre com
// a cara nova ligada.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" node scripts/linux/notas-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const binario = process.env.BINARIO ?? join(raiz, "target/debug/novasce-tenancy");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "notas-fotos"));
const PORTA = Number(process.env.PORTA ?? 4457);
const QUANTAS = Number(process.env.NOTAS ?? 5000);
const casa = mkdtempSync(join(process.env.CASA_EM ?? tmpdir(), "casa da Lia "));
const programa = mkdtempSync(join(tmpdir(), "programa "));
const brain = join(casa, "Brain");
mkdirSync(fotos, { recursive: true });

// Quem carregasse alguma coisa de dentro de uma nota bateria aqui.
const batidas = [];
const espia = createServer((q, r) => (batidas.push(q.url), r.end("x")));
const portaDoEspia = await new Promise((f) => espia.listen(0, "127.0.0.1", () => f(espia.address().port)));

const por = (c, t) => {
  mkdirSync(dirname(join(brain, c)), { recursive: true });
  writeFileSync(join(brain, c), t);
};
const ler = (c) => readFileSync(join(brain, c), "utf8");
const NFD = "Reunia\u0303o de quinta";
por("Início.md", "# Início\n\nO que há de novo no Ateliê: a [[Vitrine de novembro]] e a [[Reunião de quinta]].\n");
por("Ideias/Vitrine de novembro.md", "---\nestado: em andamento\nquem: Lia\n---\n# Vitrine de novembro\n\nA ideia é mostrar **o processo**, da madeira crua à moldura pronta, com as [[Medidas das molduras]] à vista.\n\n## O que falta\n\n- [x] separar a madeira\n- [ ] escolher a luz\n- [ ] escrever as etiquetas\n\n> Menos peças, mais espaço entre elas.\n\n```tenancy\ntipo: cartoes\n```\n\n![[Anexos/planta.png]]\n\n#ateliê\n");
por("Oficina/Medidas das molduras.md", "# Medidas das molduras\n\n- 30 por 40\n- 40 por 60\n");
por(`Reuniões/${NFD}.md`, `# ${NFD}\r\n\r\nA pauta é a luz.\r\nFim.\r\n`);
por("CRLF.md", "\uFEFFum\r\ndois\r\ntrês\r\n");
por("velha.md", Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]));
por("fechada.md", "não se mexe\n");
por("hostil.md", `cursor\n\n<script>document.title = "INVADIU"; fetch("http://127.0.0.1:${portaDoEspia}/script")</script>\n\n<img src="http://127.0.0.1:${portaDoEspia}/img" onerror="document.title='INVADIU'">\n\n<iframe src="http://127.0.0.1:${portaDoEspia}/iframe"></iframe>\n\n<link rel="stylesheet" href="http://127.0.0.1:${portaDoEspia}/css">\n\n![rastro](http://127.0.0.1:${portaDoEspia}/imagem.png)\n\n![[../../fora.png]]\n\n[clique](javascript:document.title='INVADIU')\n\n[arquivo](file:///etc/passwd)\n\n[para fora](../../segredo.md)\n\n<style>body{display:none}</style>\n`);
const PALAVRAS = "madeira luz papel tinta moldura vitrine etiqueta caderno balcão prova medida corte cola pano fio".split(" ");
for (let i = 0; i < QUANTAS; i++) {
  const frase = (n) => Array.from({ length: n }, (_, k) => PALAVRAS[(i * 7 + k * 3) % PALAVRAS.length]).join(" ");
  por(`Acervo/Pasta ${i % 60}/Nota ${i}.md`, `# Nota ${i}\n\n${`${frase(12)}.\n`.repeat(18)}\n${i % 25 === 0 ? "Ver a [[Vitrine de novembro]]." : `Ver a [[Nota ${(i + 1) % QUANTAS}]].`}\n`);
}
por("Acervo/Pasta 7/Agulha.md", "# Agulha\n\nA palavra é paralelepípedo.\n");
por("Grande.md", `# Grande\n\n${Array.from({ length: 20_000 }, (_, i) => (i % 10 === 0 ? `## Parte ${i}` : `- linha ${i} com **peso**, [[Nota ${i % QUANTAS}]] e \`código\``)).join("\n")}\n`);
mkdirSync(join(brain, "repos/atelie-site/.git"), { recursive: true });
writeFileSync(join(brain, "repos/atelie-site/LEIA.md"), "não é nota");
writeFileSync(join(casa, "segredo.md"), "reservado");
symlinkSync(join(casa, "segredo.md"), join(brain, "atalho.md"));
symlinkSync(casa, join(brain, "volta"));

const env = { ...process.env, HOME: casa, XDG_DATA_HOME: join(programa, "dados"), XDG_CACHE_HOME: join(programa, "cache"), XDG_CONFIG_HOME: join(programa, "config"), SHELL: "/bin/bash", WEBKIT_DISABLE_DMABUF_RENDERER: "1", LIBGL_ALWAYS_SOFTWARE: "1", NO_AT_BRIDGE: "1", TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" };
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
const jsDepois = (script, ...args) => http("POST", `/session/${s}/execute/async`, { script, args });
const ate = async (nome, f, ms = 15_000) => {
  const fim = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > fim) throw new Error(`não aconteceu: ${nome}`);
    await espera(50);
  }
};
const clicar = (rotulo) => ate(`o botão ${rotulo}`, () => js(`const casa = document.querySelector("[role=dialog]") ?? document; const b = [...casa.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim() === arguments[0] && !x.disabled); if (b) b.click(); return !!b;`, rotulo));
const campo = (seletor, valor) => ate(`o campo ${seletor}`, () => js(`const c = document.querySelector(arguments[0]); if (!c) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(c, arguments[1]); c.dispatchEvent(new Event("input", { bubbles: true })); return true;`, seletor, valor));
const textos = () => js(`return document.body.innerText;`);
const situacao = () => js(`return document.querySelector("[data-regiao=situacao]")?.textContent ?? "";`);
const faixa = () => js(`return document.querySelector("[data-regiao=faixa-da-nota]")?.innerText ?? "";`);
const foto = async (nome) => {
  await espera(250);
  writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64"));
};
/** Abre pela busca no nome, como a pessoa faz. */
async function abrir(nome) {
  await clicar("No nome");
  await campo("[aria-label='Procurar nas notas']", nome);
  await ate(`achar ${nome}`, () => js(`const b = [...document.querySelectorAll(".notas-achado")].find((x) => x.firstChild.textContent.normalize("NFC") === arguments[0].normalize("NFC")); if (b) b.click(); return !!b;`, nome));
  await ate(`abrir ${nome}`, () => js(`return !!document.querySelector(".cm-content") && document.querySelector(".notas-trilha strong")?.textContent.normalize("NFC") === arguments[0].normalize("NFC");`, nome));
  await espera(150);
}
/** Clica no fim do texto e digita pelo teclado do WebDriver. */
async function digitarNoFim(texto) {
  await js(`const c = document.querySelector(".cm-content"); c.focus(); const l = c.lastElementChild; getSelection().selectAllChildren(l); getSelection().collapseToEnd();`);
  await espera(80);
  const acoes = [...texto].flatMap((t) => [{ type: "keyDown", value: t }, { type: "keyUp", value: t }]);
  await http("POST", `/session/${s}/actions`, { actions: [{ type: "key", id: "teclado", actions: acoes }] });
  await ate("as teclas", () => js(`return document.querySelector(".cm-content").innerText.replaceAll("\\u00a0", " ").includes(arguments[0]);`, texto), 3_000).catch(() => {});
}
const gravada = () => ate("gravar", async () => (await situacao()) === "Gravada");
const semSobra = () => {
  const sobras = [];
  const andar = (p) => readdirSync(p, { withFileTypes: true }).forEach((d) => (d.isDirectory() ? andar(join(p, d.name)) : d.name.startsWith(".tenancy-") && sobras.push(d.name)));
  andar(brain);
  return sobras.length === 0;
};

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  const c = await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: binario, args: [] } } } });
  s = c.sessionId;
  await http("POST", `/session/${s}/window/rect`, { width: 1200, height: 800 }).catch(() => {});
  await ate("a janela", () => js(`return !!document.querySelector(".janela, .estado-da-tela");`));

  const nova = process.env.CARA === "nova";
  if (nova) {
    await clicar("Ajustes");
    await clicar("Cara nova");
    await ate("a cara nova", () => js(`return !!document.querySelector(".cn-menu");`));
  }

  // Abrir: do clique em Notas até a árvore com a conta.
  let ms = await jsDepois(`const fim = arguments[arguments.length - 1]; const t = performance.now(); [...document.querySelectorAll("button")].find((b) => b.textContent === "Notas").click(); const o = () => document.querySelector(".notas-total")?.textContent ? requestAnimationFrame(() => setTimeout(() => fim(performance.now() - t), 0)) : setTimeout(o, 5); o();`);
  const total = Number(await js(`return document.querySelector(".notas-total").textContent;`));
  passa("a lista abre com milhares de notas, sem código nem o que sai da pasta", total === QUANTAS + 11, `${total} notas em ${Math.round(ms)} ms, ${await js(`return document.querySelectorAll("[role=treeitem]").length;`)} linhas na tela`);
  await foto("01-lista");

  await abrir("Vitrine de novembro");
  passa("a nota abre desenhada", (await textos()).includes("As visões do Tenancy ainda não abrem aqui") && (await textos()).includes("Imagem: Anexos/planta.png"));
  await js(`document.querySelector("[aria-label='Procurar nas notas']").focus();`);
  await campo("[aria-label='Procurar nas notas']", "");
  await foto("02-nota-aberta");

  ms = await jsDepois(`const fim = arguments[arguments.length - 1]; const c = document.querySelector("[aria-label='Procurar nas notas']"); const t = performance.now(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(c, "nota 49"); c.dispatchEvent(new Event("input", { bubbles: true })); requestAnimationFrame(() => setTimeout(() => fim(performance.now() - t), 0));`);
  passa("procurar no nome", (await textos()).includes("As 30 primeiras"), `${Math.round(ms)} ms`);
  await clicar("No texto");
  ms = await jsDepois(`const fim = arguments[arguments.length - 1]; const c = document.querySelector("[aria-label='Procurar nas notas']"); const t = performance.now(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(c, "PARALELEPIPEDO"); c.dispatchEvent(new Event("input", { bubbles: true })); const o = () => [...document.querySelectorAll(".notas-achado")].some((x) => x.textContent.includes("paralelepípedo")) ? fim(performance.now() - t) : setTimeout(o, 5); o();`);
  passa("procurar no texto, sem acento, em todas", true, `${Math.round(ms)} ms, com os 250 ms de espera da digitação`);
  await campo("[aria-label='Procurar nas notas']", "madeira");
  await ate("a busca", async () => (await textos()).includes("As 50 primeiras"));
  await foto("03-busca-no-texto");

  // CRLF e BOM: só o que a pessoa digitou muda.
  await abrir("CRLF");
  await digitarNoFim("quatro ção");
  // "Gravada" pode ser a do começo da digitação: vale quando a última letra chegou ao disco.
  await ate("a última letra", () => ler("CRLF.md").endsWith("ção"), 3_000).catch(() => {});
  await gravada();
  passa("CRLF e BOM ficam", ler("CRLF.md") === "\uFEFFum\r\ndois\r\ntrês\r\nquatro ção", JSON.stringify(ler("CRLF.md")));

  // NFD no nome: abre, grava no mesmo arquivo, e o link em NFC acha.
  await abrir("Reunião de quinta");
  await digitarNoFim("Oi");
  await gravada();
  passa("o nome decomposto segue um arquivo só", readdirSync(join(brain, "Reuniões")).join() === `${NFD}.md` && ler(`Reuniões/${NFD}.md`).endsWith("Fim.\r\nOi"));
  await abrir("Início");
  passa("o link em NFC acha o nome em NFD", (await js(`return document.querySelectorAll(".cm-link-quebrado").length;`)) === 0);

  // Renomear com milhares de notas.
  await abrir("Vitrine de novembro");
  await clicar("Renomear");
  await campo("[role=dialog] input", "Vitrine de verão");
  passa("a folha fica no meio da janela", await js(`const r = document.querySelector("[role=dialog]").getBoundingClientRect(); return Math.abs(r.top + r.bottom - innerHeight) < 3 && Math.abs(r.left + r.right - innerWidth) < 3;`));
  await foto("04-renomear");
  const t0 = Date.now();
  await clicar("Renomear");
  await ate("renomear", () => existsSync(join(brain, "Ideias/Vitrine de verão.md")) && !existsSync(join(brain, "Ideias/Vitrine de novembro.md")));
  await ate("o recado", async () => (await textos()).includes("foram acertadas"), 30_000);
  const citam = 1 + Math.ceil(QUANTAS / 25);
  passa("renomear acerta quem aponta", (await textos()).includes(`${citam} notas que apontam`) && ler("Início.md").includes("[[Vitrine de verão]]") && ler("Acervo/Pasta 0/Nota 0.md").includes("[[Vitrine de verão]]"), `${citam} notas em ${Date.now() - t0} ms`);
  await foto("05-renomeada");
  await clicar("Desfazer");
  await ate("desfazer", () => existsSync(join(brain, "Ideias/Vitrine de novembro.md")) && ler("Acervo/Pasta 0/Nota 0.md").includes("[[Vitrine de novembro]]"), 30_000);
  await ate("o recado do desfazer", async () => (await textos()).includes("A nota voltou ao que era."), 30_000);
  passa("desfazer volta tudo", ler("Início.md").includes("[[Vitrine de novembro]]"));

  // Mudou por fora: sem nada por gravar, acompanha; no meio da digitação, pergunta.
  await abrir("Início");
  appendFileSync(join(brain, "Início.md"), "\nLinha do Obsidian.\n");
  await ate("acompanhar o disco", async () => (await textos()).includes("Linha do Obsidian."), 8_000);
  passa("a mudança de fora aparece sozinha", true);
  writeFileSync(join(brain, "Início.md"), "# Início\n\nReescrita fora daqui.\n");
  await digitarNoFim("meu texto");
  await ate("o conflito", async () => (await faixa()).includes("Qual fica?"));
  passa("no conflito nada se grava por cima", ler("Início.md") === "# Início\n\nReescrita fora daqui.\n" && (await textos()).includes("meu texto"));
  passa("a faixa do conflito aparece inteira", await js(`return [...document.querySelectorAll(".notas-faixa .textos > *")].every((x) => x.scrollWidth <= x.clientWidth);`));
  await foto("06-conflito");
  await clicar("Ver a do disco");
  await foto("07-conflito-a-do-disco");
  await clicar("Guardar as duas");
  const ladoALado = await ate("a nota ao lado", () => readdirSync(brain).find((n) => n.startsWith("Início (o que escrevi em ")));
  passa("guardar as duas não perde nenhuma", ler(ladoALado).includes("meu texto") && ler("Início.md").includes("Reescrita"));

  // Some do disco.
  renameSync(join(brain, "Oficina/Medidas das molduras.md"), join(casa, "levada.md"));
  await abrir("CRLF");
  renameSync(join(brain, "CRLF.md"), join(casa, "levada 2.md"));
  await ate("sumir", async () => (await faixa()).includes("não está mais onde estava"), 8_000);
  passa("a nota que sumiu não volta sozinha", !existsSync(join(brain, "CRLF.md")));
  await foto("08-sumiu");
  await clicar("Gravar de novo");
  await gravada();
  passa("gravar de novo põe o mesmo texto", ler("CRLF.md") === "\uFEFFum\r\ndois\r\ntrês\r\nquatro ção");

  await abrir("velha");
  await digitarNoFim("x");
  await espera(700);
  passa("o que não é UTF-8 só se lê", (await situacao()) === "Só para ler" && readFileSync(join(brain, "velha.md")).equals(Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a])));
  await foto("09-so-leitura");

  // A nota hostil, na janela de verdade.
  await abrir("hostil");
  await espera(800);
  passa("a nota hostil não executa nem carrega nada", batidas.length === 0 && !(await js(`return document.title;`)).includes("INVADIU") && (await js(`return getComputedStyle(document.body).display;`)) !== "none" && (await js(`return document.querySelectorAll(".cm-content script, .cm-content iframe, .cm-content link, .cm-content style, .cm-content img[src]").length;`)) === 0, `${batidas.length} pedidos`);
  for (const l of ["clique", "arquivo", "para fora"]) await js(`const l = [...document.querySelectorAll("[data-href]")].find((x) => x.textContent === arguments[0]); l.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));`, l);
  await espera(300);
  passa("os links de dentro dela não levam a lugar nenhum", batidas.length === 0 && !(await js(`return document.title;`)).includes("INVADIU") && !(await textos()).includes("reservado"));
  await foto("10-hostil");
  await clicar("Entendi");
  await campo("[aria-label='Procurar nas notas']", "atalho");
  await ate("o atalho", () => js(`const b = document.querySelector(".notas-achado"); if (b) b.click(); return !!b;`));
  await ate("a recusa", async () => (await textos()).includes("É um atalho para fora das notas."));
  passa("o atalho para fora não abre", !(await textos()).includes("reservado"));

  // Sem permissão.
  if (process.getuid() !== 0) {
    chmodSync(join(brain, "fechada.md"), 0o444);
    await abrir("fechada");
    await digitarNoFim("texto que não pode sumir");
    await ate("a faixa", async () => (await faixa()).includes("o sistema não deixa mexer"));
    passa("sem permissão, o arquivo fica e o texto também", ler("fechada.md") === "não se mexe\n" && (await textos()).includes("texto que não pode sumir"));
    await foto("11-sem-permissao");
    chmodSync(join(brain, "fechada.md"), 0o644);
    await ate("tentar sozinho", () => ler("fechada.md").includes("texto que não pode sumir"), 8_000);
    passa("a permissão voltou: grava sozinho", true);
  }

  // Disco cheio, só num disco pequeno.
  if (process.env.CASA_EM) {
    await abrir("fechada");
    const antes = ler("fechada.md");
    const enchimento = join(casa, "enchimento");
    for (const tamanho of [1 << 20, 4096, 1])
      try {
        for (;;) appendFileSync(enchimento, Buffer.alloc(tamanho));
      } catch (e) {
        if (e.code !== "ENOSPC") throw e;
      }
    await digitarNoFim(" e mais isto");
    await ate("a faixa", async () => (await faixa()).includes("sem espaço"));
    passa("sem espaço, o arquivo fica inteiro e o texto na tela", ler("fechada.md") === antes && (await textos()).includes("e mais isto"));
    await foto("12-sem-espaco");
    rmSync(enchimento);
    await ate("tentar sozinho", () => ler("fechada.md").includes("e mais isto"), 8_000);
    passa("o espaço voltou: grava sozinho", true);
  }

  // Nota nova e a de hoje: nada no disco até a primeira tecla.
  await campo("[aria-label='Procurar nas notas']", "");
  await clicar("Nova nota");
  await campo("[role=dialog] .notas-campo:nth-of-type(1) input", "Luz da vitrine");
  await foto("13-nova-nota");
  await clicar("Criar");
  await ate("a nova", async () => (await situacao()) === "Ainda sem texto");
  const nasceu = () => readdirSync(brain, { recursive: true }).some((x) => String(x).endsWith("Luz da vitrine.md"));
  const antesDaTecla = nasceu();
  await digitarNoFim("Spot quente");
  await gravada();
  passa("a nota nova só nasce com a primeira tecla", !antesDaTecla && nasceu());
  await clicar("Nota de hoje");
  await ate("a de hoje", async () => (await situacao()) === "Ainda sem texto");
  passa("abrir a de hoje não cria arquivo", !existsSync(join(brain, "Diário")));
  await digitarNoFim("Chegou a luz");
  await gravada();
  passa("a de hoje nasce com a primeira tecla", readdirSync(join(brain, "Diário")).length === 1);
  await foto("14-hoje");

  // Digitar na nota grande, pela entrada de texto do próprio navegador.
  const t1 = Date.now();
  await abrir("Grande");
  const abriuEm = Date.now() - t1;
  await js(`document.querySelector(".cm-content").focus();`);
  const tempos = await jsDepois(`const fim = arguments[arguments.length - 1]; (async () => { const t = []; for (let i = 0; i < 300; i++) { const a = performance.now(); document.execCommand("insertText", false, i % 30 === 29 ? " " : "abcdefghijç"[i % 11]); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); t.push(performance.now() - a); } t.sort((x, y) => x - y); return [t[150], t[285], t[299]]; })().then(fim, (e) => fim(String(e)));`);
  await gravada();
  passa("digitar numa nota de 20 mil linhas", Array.isArray(tempos) && tempos[1] < 50, `${Math.round(statSync(join(brain, "Grande.md")).size / 1024)} KB, abriu em ${abriuEm} ms, tecla até a pintura: metade em ${tempos[0]?.toFixed?.(1)} ms, 95% em ${tempos[1]?.toFixed?.(1)} ms, pior ${tempos[2]?.toFixed?.(1)} ms`);
  passa("a nota grande chegou inteira ao disco", ler("Grande.md").includes("abcdefghijç") && ler("Grande.md").split("\n").length === 20_003);
  await foto("15-grande");

  await js(`localStorage.setItem("tenancy.escolhas", JSON.stringify({ modoAvancado: true, tema: "escuro", caraNova: arguments[0] })); location.reload();`, nova);
  await espera(500);
  await clicar("Notas");
  await abrir("Vitrine de novembro");
  await campo("[aria-label='Procurar nas notas']", "");
  await foto("16-escuro");
  passa("a página é a da cara pedida", (await js(`return !!document.querySelector(".notas.cara.cn-pagina");`)) === nova);
  passa("nenhum arquivo temporário sobrou", semSobra());
  passa("nada foi gravado fora das notas", readFileSync(join(casa, "segredo.md"), "utf8") === "reservado");
} catch (e) {
  passa("a prova chegou ao fim", false, String(e));
  if (s) {
    console.log((await textos().catch(() => "")).slice(0, 1500));
    await foto("99-falha").catch(() => {});
  }
} finally {
  if (s) await http("DELETE", `/session/${s}`).catch(() => {});
  driver.kill();
  espia.close();
  rmSync(casa, { recursive: true, force: true });
  rmSync(programa, { recursive: true, force: true });
}
console.log(`${resultados.filter(Boolean).length} de ${resultados.length}`);
process.exit(resultados.every(Boolean) ? 0 : 1);
