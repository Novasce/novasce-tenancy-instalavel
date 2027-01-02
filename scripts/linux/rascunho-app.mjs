// A prova do rascunho das Notas no app de verdade, no Linux: o app aberto pelo WebKitWebDriver
// leva SIGKILL no meio da digitação, muitas vezes, e o texto tem de voltar na abertura seguinte.
// Só morre o processo que esta prova abriu. Casa e brain inventados, em pasta temporária. Precisa
// do mesmo que o `p3-app.mjs`. Com BRAIN_EM=<pasta num disco pequeno> prova o disco das notas
// cheio; com DADOS_EM, também o disco da cópia. Com `CARA=nova`, a mesma prova corre com a cara nova.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" node scripts/linux/rascunho-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const binario = realpathSync(process.env.BINARIO ?? join(raiz, "target/debug/novasce-tenancy"));
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "rascunho-fotos"));
const QUEDAS = Number(process.env.QUEDAS ?? 20);
const casa = mkdtempSync(join(process.env.BRAIN_EM ?? tmpdir(), "casa da Lia "));
const programa = mkdtempSync(join(process.env.DADOS_EM ?? tmpdir(), "programa "));
const brain = join(casa, "Brain");
const rascunhos = join(programa, "dados/com.novasce.Tenancy/rascunhos");
const registro = join(tmpdir(), `rascunho-app-${process.pid}.log`);
mkdirSync(fotos, { recursive: true });

const por = (c, t) => (mkdirSync(dirname(join(brain, c)), { recursive: true }), writeFileSync(join(brain, c), t));
const ler = (c) => readFileSync(join(brain, c), "utf8");
por("Início.md", "# Início\n\nO que há de novo no Ateliê.\n");
por("Ideias/Vitrine de novembro.md", "---\nestado: em andamento\nquem: Lia\n---\n# Vitrine de novembro\n\nA ideia é mostrar **o processo**, da madeira crua à moldura pronta.\n\n## O que falta\n\n- [x] separar a madeira\n- [ ] escolher a luz\n");
por("Medidas.md", "\uFEFF# Medidas\r\n\r\n- 30 por 40\r\n");
por("Digitar.md", "# Digitar\n\n");
if (!process.env.BRAIN_EM) por("Grande.md", `# Grande\n\n${Array.from({ length: 20_000 }, (_, i) => (i % 10 === 0 ? `## Parte ${i}` : `- linha ${i} com **peso**, [[Nota ${i % 5000}]] e \`código\``)).join("\n")}\n`);

const env = { ...process.env, HOME: casa, XDG_DATA_HOME: join(programa, "dados"), XDG_CACHE_HOME: join(programa, "cache"), XDG_CONFIG_HOME: join(programa, "config"), SHELL: "/bin/bash", WEBKIT_DISABLE_DMABUF_RENDERER: "1", LIBGL_ALWAYS_SOFTWARE: "1", NO_AT_BRIDGE: "1", TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" };
const resultados = [];
const passa = (nome, ok, extra = "") => {
  resultados.push(!!ok);
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}${extra ? `: ${extra}` : ""}`);
};
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (nome, f, ms = 15_000) => {
  for (const fim = Date.now() + ms; ; await espera(30)) {
    const v = await f();
    if (v) return v;
    if (Date.now() > fim) throw new Error(`não aconteceu: ${nome}`);
  }
};

let porta = Number(process.env.PORTA ?? 4470);
/** Um app aberto: o driver dele, a sessão e o processo, achado pelo binário e pela casa desta prova. */
class Aberto {
  static todos = new Set();
  static async novo(comNotas = true) {
    const a = new Aberto();
    a.porta = porta++;
    const saida = openSync(registro, "a");
    a.driver = spawn("WebKitWebDriver", [`--port=${a.porta}`], { env, stdio: ["ignore", saida, saida] });
    Aberto.todos.add(a);
    await ate("o driver", () => fetch(`http://127.0.0.1:${a.porta}/status`).then(() => true, () => false));
    const antes = new Set(doApp());
    a.s = (await a.http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: binario, args: [] } } } })).sessionId;
    a.pid = doApp().find((p) => !antes.has(p));
    await a.http("POST", `/session/${a.s}/window/rect`, { width: 1200, height: 800 }).catch(() => {});
    await a.ate("a janela", `return !!document.querySelector(".janela")`);
    if (process.env.CARA === "nova" && !(await a.js(`return !!document.querySelector(".cn-menu");`))) {
      await a.clicar("Ajustes");
      await a.clicar("Cara nova");
      await a.ate("a cara nova", `return !!document.querySelector(".cn-menu");`);
    }
    await a.clicar("Notas");
    if (process.env.CARA === "nova") await a.ate("as Notas na cara nova", `return !!document.querySelector(".notas.cara.cn-pagina")`);
    // Sem a pasta das notas não há lista.
    if (comNotas) await a.ate("a lista", `return !!document.querySelector(".notas-total")?.textContent`);
    return a;
  }
  async http(metodo, caminho, corpo) {
    const r = await fetch(`http://127.0.0.1:${this.porta}${caminho}`, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo), headers: { "content-type": "application/json" } });
    const j = await r.json();
    if (j.value?.error) throw new Error(`${j.value.error}: ${j.value.message}`);
    return j.value;
  }
  js = (script, ...args) => this.http("POST", `/session/${this.s}/execute/sync`, { script, args });
  ate = (nome, script, ...args) => ate(nome, () => this.js(script, ...args));
  clicar = (rotulo) => this.ate(`o botão ${rotulo}`, `const casa = document.querySelector("[role=dialog]") ?? document; const b = [...casa.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim() === arguments[0] && !x.disabled); if (b) b.click(); return !!b;`, rotulo);
  campo = (seletor, valor) => this.ate(`o campo ${seletor}`, `const c = document.querySelector(arguments[0]); if (!c) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(c, arguments[1]); c.dispatchEvent(new Event("input", { bubbles: true })); return true;`, seletor, valor);
  textos = () => this.js(`return document.body.innerText;`);
  situacao = () => this.js(`return document.querySelector("[data-regiao=situacao]")?.textContent ?? "";`);
  faixa = () => this.js(`return document.querySelector("[data-regiao=faixa-da-nota]")?.innerText ?? "";`);
  recado = () => this.js(`return document.querySelector("[data-regiao=recado]")?.innerText ?? "";`);
  /**
   * O que a nota espera da pessoa. A cópia que volta passa por "Por recuperar" e, se a queda foi no
   * meio da gravação, pode ir dali para "Mudou no disco": só vale a situação parada há meio segundo.
   */
  async assentar() {
    let desta = "";
    let desde = 0;
    return ate("a nota assentar", async () => {
      const agora = await this.situacao();
      if (agora !== desta) [desta, desde] = [agora, Date.now()];
      return ["Gravada", "Por recuperar", "Mudou no disco"].includes(desta) && Date.now() - desde >= 500 && desta;
    });
  }
  /** Fica com o texto de quem escrevia, qualquer que seja a pergunta, até a nota estar gravada. */
  async ficarComOMeu() {
    for (let i = 0; i < 4; i++) {
      const s = await this.assentar();
      if (s === "Gravada") return;
      await this.clicar(s === "Por recuperar" ? "Recuperar" : "A minha");
    }
    throw new Error(`a nota não ficou gravada: ${await this.situacao()}`);
  }
  /** O texto inteiro do editor, e não só as linhas desenhadas. */
  texto = () => this.js(`return document.querySelector(".cm-content")?.cmTile.root.view.state.doc.toString() ?? "";`);
  /** Espera o editor mostrar as peças que voltaram. */
  pecas = () => ate("as peças", async () => ultimaPeca(await this.texto()));
  async foto(nome) {
    await espera(300);
    writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await this.http("GET", `/session/${this.s}/screenshot`), "base64"));
  }
  async abrir(nome) {
    await this.ate(`achar ${nome}`, `const c = document.querySelector("[aria-label='Procurar nas notas']"); if (c.value !== arguments[0]) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(c, arguments[0]); c.dispatchEvent(new Event("input", { bubbles: true })); return false; } const b = [...document.querySelectorAll(".notas-achado")].find((x) => x.firstChild.textContent === arguments[0]); if (b) b.click(); return !!b;`, nome);
    await this.ate(`abrir ${nome}`, `return !!document.querySelector(".cm-content") && document.querySelector(".notas-trilha strong")?.textContent === arguments[0];`, nome);
    await this.campo("[aria-label='Procurar nas notas']", "");
    await espera(150);
  }
  noFim = () => this.js(`const c = document.querySelector(".cm-content"); const v = c.cmTile.root.view; v.dispatch({ selection: { anchor: v.state.doc.length }, scrollIntoView: true }); c.focus();`);
  /** Digita no fim sem parar, uma peça a cada 30 ms. Cada peça leva a conta e a hora em que entrou. */
  digitarSemParar = async () => (await this.noFim(), this.js(`let i = 0; window.ultima = 0; window.parar = setInterval(() => { const hora = Date.now(); if (document.execCommand("insertText", false, "[" + i++ + ":" + hora + "]")) window.ultima = hora; }, 30); return true;`));
  /** A hora da última peça digitada; a queda vem logo em seguida. */
  ultima = () => this.js(`return window.ultima;`);
  digitar = async (t) => (await this.noFim(), this.js(`document.execCommand("insertText", false, arguments[0]);`, t));
  /** A queda: SIGKILL só no processo que esta prova abriu. */
  matar() {
    if (!this.pid || readlinkSync(`/proc/${this.pid}/exe`) !== binario) throw new Error("não achei o processo que abri");
    process.kill(this.pid, "SIGKILL");
    this.fechar();
  }
  fechar() {
    this.driver.kill();
    Aberto.todos.delete(this);
  }
  async sair() {
    await this.http("DELETE", `/session/${this.s}`).catch(() => {});
    this.fechar();
    await ate("o app sair", () => !doApp().includes(this.pid));
  }
}
/** Os processos do app que rodam com a casa desta prova. */
function doApp() {
  return readdirSync("/proc").filter((p) => /^\d+$/.test(p)).filter((p) => {
    try {
      return readlinkSync(`/proc/${p}/exe`) === binario && readFileSync(`/proc/${p}/environ`, "utf8").split("\0").includes(`HOME=${casa}`);
    } catch {
      return false;
    }
  }).map(Number);
}
const andar = (p) => (existsSync(p) ? readdirSync(p, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? andar(join(p, d.name)) : [join(p, d.name)])) : []);
const guardados = () => andar(rascunhos).filter((p) => p.endsWith(".rascunho"));
/** As peças que voltaram: em ordem, sem buraco. Devolve a hora da última. */
function ultimaPeca(texto) {
  const pecas = [...texto.matchAll(/\[(\d+):(\d+)\]/g)];
  // A última digitação da nota: a conta recomeça do zero a cada queda.
  const comeco = pecas.findLastIndex((x) => x[1] === "0");
  if (comeco < 0) return null;
  const desta = pecas.slice(comeco);
  return desta.every((x, i) => Number(x[1]) === i) ? { quantas: desta.length, hora: Number(desta.at(-1)[2]) } : null;
}
const resumo = (v) => (v.sort((a, b) => a - b), `metade em ${v[v.length >> 1]} ms, pior ${v.at(-1)} ms, em ${v.length} quedas`);

async function quedas(nome, quantas) {
  const perdas = [];
  let voltou = 0;
  let sozinho = 0;
  let mudaram = 0;
  let a = await Aberto.novo();
  for (let n = 0; n < quantas; n++) {
    await a.abrir(nome);
    await a.ficarComOMeu();
    const comecou = Date.now();
    await a.digitarSemParar();
    // Um instante diferente a cada vez: dentro da pausa, no meio da gravação, logo depois dela.
    await espera(600 + ((n * 787) % 3400));
    const digitada = await a.ultima();
    a.matar();
    await ate("morrer", () => doApp().length === 0);
    const noDisco = ler(`${nome}.md`);
    a = await Aberto.novo();
    await espera(100);
    const esperando = await a.js(`return !!document.querySelector("button.notas-aviso");`);
    if (ler(`${nome}.md`) !== noDisco) sozinho++;
    await a.abrir(nome);
    if ((await a.assentar()) === "Mudou no disco") mudaram++;
    const peca = ultimaPeca(await a.texto());
    if (peca && peca.hora >= comecou) {
      if (esperando) voltou++;
      perdas.push(Math.max(0, digitada - peca.hora));
    } else console.log(`queda ${n}: nada do que se digitou em ${digitada - comecou} ms voltou`);
  }
  await a.ficarComOMeu();
  await ate("a cópia sumir", () => guardados().length === 0);
  await a.sair();
  passa(`${quantas} quedas digitando sem parar em ${nome}: o texto volta sem buraco`, perdas.length === quantas && sozinho === 0, `${voltou} voltaram pelo rascunho e ${perdas.length - voltou} já estavam na nota, ${mudaram} com a nota mudada no disco; texto perdido, em tempo de digitação: ${resumo(perdas)}`);
  passa(`a perda em ${nome} fica abaixo de meio segundo`, perdas.length > 0 && perdas.at(-1) < 500);
}

/**
 * Cai com texto que não chegou à nota. A nota também se grava no meio da digitação, e a cópia
 * recomeça dali: a queda espera quatro trechos novos nela, e não um tempo fixo.
 */
async function cairDigitando(a) {
  await a.digitarSemParar();
  await espera(600);
  const trechos = (p) => (existsSync(p) ? readFileSync(p, "latin1").split("\n").length - 2 : 0);
  await ate("quatro trechos na cópia", () => guardados().some((p) => trechos(p) >= 4));
  a.matar();
  await ate("morrer", () => doApp().length === 0);
}

try {
  if (!process.env.BRAIN_EM) {
    await quedas("Digitar", QUEDAS);
    await quedas("Grande", Math.ceil(QUEDAS / 2));
    passa("recuperado, a cópia some", guardados().length === 0, `${guardados().length} rascunhos`);

    // O caminho inteiro na tela, com as fotos.
    let a = await Aberto.novo();
    await a.abrir("Vitrine de novembro");
    await a.noFim();
    const antes = ler("Ideias/Vitrine de novembro.md");
    // Uma tecla a cada 100 ms: menos do que a pausa que grava.
    await a.js(`const t = [..."Luz quente"]; const r = setInterval(() => t.length ? document.execCommand("insertText", false, t.shift()) : clearInterval(r), 100);`);
    await espera(1_250);
    const modos = guardados().map((p) => [p, dirname(p), rascunhos].map((x) => (statSync(x).mode & 0o777).toString(8)).join(" "));
    passa("só o usuário lê a cópia e as pastas dela", modos.length === 1 && modos[0] === "600 700 700", modos.join());
    a.matar();
    passa("a nota ainda não tem o texto", ler("Ideias/Vitrine de novembro.md") === antes);
    a = await Aberto.novo();
    await ate("o recado", async () => (await a.recado()).includes("O Tenancy fechou antes de gravar o que você escreveu em Vitrine de novembro."));
    await a.foto("01-voltou-ao-abrir");
    await a.clicar("Entendi");
    await a.clicar("Ver o texto");
    await ate("o texto", async () => (await a.situacao()) === "Por recuperar" && (await a.texto()).includes("Luz quen"));
    await espera(4_000);
    passa("nada se grava sozinho", ler("Ideias/Vitrine de novembro.md") === antes);
    await a.foto("02-por-recuperar");
    await a.clicar("Ver a do disco");
    await a.foto("03-a-do-disco");
    await a.clicar("Descartar");
    await ate("descartar", async () => (await a.situacao()) === "Gravada" && !(await a.texto()).includes("Luz quen"));
    await a.foto("04-descartado-com-desfazer");
    await a.clicar("Desfazer");
    await ate("voltar do descarte", async () => (await a.situacao()) === "Por recuperar" && (await a.texto()).includes("Luz quen"));
    await a.clicar("Recuperar");
    await ate("gravar", () => ler("Ideias/Vitrine de novembro.md").includes("Luz quen"));
    await ate("a cópia sumir", () => guardados().length === 0, 3_000);
    passa("ver a do disco, descartar, desfazer e recuperar", ler("Ideias/Vitrine de novembro.md").startsWith(antes.trimEnd()));
    await a.foto("05-recuperado");

    // A nota nova que não chegou a nascer.
    await a.clicar("Nova nota");
    await a.campo("[role=dialog] .notas-campo:nth-of-type(1) input", "Luz da vitrine");
    await a.clicar("Criar");
    await ate("a nova", async () => (await a.situacao()) === "Ainda sem texto");
    await espera(300);
    await cairDigitando(a);
    const nasceu = () => readdirSync(brain, { recursive: true }).find((x) => String(x).endsWith("Luz da vitrine.md"));
    const antesDeRecuperar = nasceu();
    a = await Aberto.novo();
    await a.clicar("Ver o texto");
    await ate("a nova de volta", async () => (await a.situacao()) === "Por recuperar");
    await a.foto("06-nota-nova-que-nao-nasceu");
    await a.clicar("Recuperar");
    await ate("nascer", nasceu);
    passa("a nota nova que não nasceu volta, e só nasce ao recuperar", !antesDeRecuperar && ultimaPeca(ler(nasceu())));

    // Mudou por fora enquanto o app estava fechado.
    await a.abrir("Início");
    await cairDigitando(a);
    writeFileSync(join(brain, "Início.md"), "# Início\n\nReescrita fora daqui.\n");
    a = await Aberto.novo();
    await a.clicar("Ver o texto");
    await ate("o conflito", async () => (await a.faixa()).includes("Qual fica?"));
    passa("mudou por fora: cai no conflito, e a do disco fica", ler("Início.md") === "# Início\n\nReescrita fora daqui.\n");
    await a.foto("07-mudou-por-fora");
    await a.clicar("Guardar as duas");
    const aoLado = await ate("a nota ao lado", () => readdirSync(brain).find((n) => n.startsWith("Início (o que escrevi em ")));
    passa("guardar as duas não perde nenhuma", ultimaPeca(ler(aoLado)) && ler("Início.md").includes("Reescrita"));

    // Movida por fora.
    await a.abrir("Medidas");
    await cairDigitando(a);
    renameSync(join(brain, "Medidas.md"), join(brain, "Ideias/Medidas de hoje.md"));
    a = await Aberto.novo();
    await a.clicar("Ver o texto");
    await ate("sumiu", async () => (await a.faixa()).includes("não está mais onde estava"));
    passa("movida por fora: não volta sozinha", !existsSync(join(brain, "Medidas.md")));
    await a.foto("08-movida-por-fora");
    await a.clicar("Gravar de novo");
    await ate("gravar de novo", () => existsSync(join(brain, "Medidas.md")));
    passa("gravar de novo guarda o jeito do arquivo", ler("Medidas.md").startsWith("\uFEFF# Medidas\r\n") );

    // Dois apps abertos.
    await a.abrir("Digitar");
    await a.digitarSemParar();
    await espera(700);
    const b = await Aberto.novo();
    passa("outro app aberto não pega o rascunho do que está vivo", !(await b.js(`return !!document.querySelector("button.notas-aviso");`)) && a.pid !== b.pid && guardados().length <= 1);
    await ate("um rascunho no disco", () => guardados().length === 1);
    a.matar();
    const c = await Aberto.novo();
    passa("com um app vivo, quem abre depois recebe o do que caiu", await c.ate("o aviso", `return !!document.querySelector("button.notas-aviso");`));
    await c.clicar("Ver o texto");
    await ate("abrir", async () => ["Por recuperar", "Mudou no disco"].includes(await c.situacao()));
    await c.ficarComOMeu();
    await b.sair();

    // Brain fora do ar, e de volta.
    await espera(500);
    await c.abrir("Digitar");
    await cairDigitando(c);
    renameSync(brain, `${brain} guardado`);
    a = await Aberto.novo(false);
    await a.clicar("Ver o texto");
    await ate("o motivo", async () => (await a.faixa()).includes("a pasta dela não está neste computador agora"));
    passa("a pasta das notas fora do ar: o texto se lê e a cópia fica", (await a.pecas()) && guardados().length === 1 && !existsSync(brain));
    await a.foto("09-pasta-fora-do-ar");
    await a.sair();
    renameSync(`${brain} guardado`, brain);

    // A última linha pela metade, e depois um byte trocado no meio.
    let p = guardados()[0];
    writeFileSync(p, readFileSync(p).subarray(0, -7));
    a = await Aberto.novo();
    await a.clicar("Ver o texto");
    await ate("o cortado", async () => ["Por recuperar", "Mudou no disco"].includes(await a.situacao()));
    passa("cortado no fim, volta até ali", (await a.pecas()) && !(await a.recado()).includes("não se leu"));
    await a.sair();
    p = guardados()[0];
    const bytes = readFileSync(p);
    const ultima = bytes.lastIndexOf(10);
    bytes[bytes.lastIndexOf(10, ultima - 1) + 25] ^= 1;
    writeFileSync(p, bytes);
    a = await Aberto.novo();
    await ate("o recado do estragado", async () => (await a.recado()).includes("ilegivel-1.txt"));
    passa("estragado no meio: fica guardado, a pessoa sabe o nome, e o começo volta", readFileSync(join(rascunhos, "ilegivel-1.txt")).equals(bytes) && (await a.js(`return !!document.querySelector("button.notas-aviso");`)));
    await a.foto("10-estragado");
    await a.sair();

    // O navegador fecha os arquivos dele logo depois do app: o que sumiu entre a lista e a leitura não tem texto.
    await espera(500);
    const lido = (x) => {
      try {
        return readFileSync(x, "latin1");
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
        return "";
      }
    };
    const fora = [...andar(programa).filter((x) => !x.startsWith(rascunhos)), registro].filter((x) => /\[\d+:\d{13}\]/.test(lido(x)));
    passa("o texto não aparece em nenhum outro arquivo do app, nem no que ele imprime", fora.length === 0, fora.join(", "));
  } else {
    // O disco das notas enche; a cópia mora em outro.
    const encher = (pasta) => {
      const p = join(pasta, "enchimento");
      for (const tamanho of [1 << 20, 4096, 1])
        try {
          for (;;) appendFileSync(p, Buffer.alloc(tamanho));
        } catch (e) {
          if (e.code !== "ENOSPC") throw e;
        }
      return p;
    };
    let a = await Aberto.novo();
    await a.abrir("Início");
    const antes = ler("Início.md");
    const enchimento = encher(casa);
    await a.digitar("texto que não pode sumir ".repeat(400));
    await ate("a faixa", async () => (await a.faixa()).includes("sem espaço"));
    if (process.env.DADOS_EM) {
      await ate("sem cópia", async () => (await a.faixa()).includes("se perde se o Tenancy fechar"));
      passa("sem espaço nem para a cópia: a faixa diz que o texto se perde ao fechar", ler("Início.md") === antes);
      await a.foto("12-sem-espaco-nem-para-a-copia");
      rmSync(enchimento);
      await ate("tentar sozinho", () => ler("Início.md").includes("não pode sumir"), 10_000);
      passa("o espaço voltou: grava sozinho, e a cópia some", await ate("sumir", () => guardados().length === 0));
      await a.sair();
    } else {
      await ate("a cópia", async () => (await a.faixa()).includes("O texto está guardado neste computador"));
      await a.foto("11-sem-espaco-com-copia");
      a.matar();
      await ate("morrer", () => doApp().length === 0);
      a = await Aberto.novo();
      await a.clicar("Ver o texto");
      await ate("voltar", async () => (await a.texto()).includes("não pode sumir"));
      passa("o disco das notas cheio e o app caiu: o texto volta", ler("Início.md") === antes);
      rmSync(enchimento);
      await a.clicar("Recuperar");
      await ate("gravar", () => ler("Início.md").includes("não pode sumir"));
      passa("com espaço, recuperar grava", true);
      await a.sair();
    }
  }
} catch (e) {
  passa("a prova chegou ao fim", false, String(e));
  for (const a of Aberto.todos) {
    console.log((await a.textos().catch(() => "")).slice(0, 900));
    await a.foto("99-falha").catch(() => {});
  }
} finally {
  for (const a of [...Aberto.todos]) await a.sair().catch(() => {});
  rmSync(casa, { recursive: true, force: true });
  rmSync(programa, { recursive: true, force: true });
  rmSync(registro, { force: true });
}
console.log(`${resultados.filter(Boolean).length} de ${resultados.length}`);
process.exit(resultados.every(Boolean) ? 0 : 1);
