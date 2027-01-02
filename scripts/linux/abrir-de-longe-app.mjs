// A prova de abrir uma sessão de longe no app de verdade, no Linux, com um Tenancy de mentira que fala o contrato:
// desligada, nada sai; ligada, o pedido novo vai sem o texto, o sim abre uma vez e perguntando antes, a recusa e o
// prazo somem com o porquê, o que não confere com o que a pessoa leu não abre, o clique daqui vale, a rede cai e volta,
// e o app que fechou não abre mais o que foi antes. E a janela que mostra o Tenancy web dentro do app não passa pelo navegador.
// Casa temporária e a CLI de mentira. Precisa do mesmo que o `p3-app.mjs`.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/abrir-de-longe-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "de-longe-fotos"));
const PORTA = Number(process.env.PORTA ?? 4561);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
const fila = join(casa, "Brain/continuar/a-continuar");
const feitos = join(casa, "Brain/continuar/continuados");
mkdirSync(fotos, { recursive: true });
mkdirSync(fila, { recursive: true });
mkdirSync(feitos, { recursive: true });
mkdirSync(join(casa, ".local/bin"), { recursive: true });
writeFileSync(join(casa, ".profile"), 'PATH="$HOME/.local/bin:$PATH"\nPS1="lia$ "\n');
symlinkSync(join(raiz, "scripts/linux/cli-de-mentira.mjs"), join(casa, ".local/bin/claude"));

const SEGREDO = "texto-que-nao-pode-sair-do-computador";
/** Um pedido da IA, como ela o deixa em Para continuar. */
function nasce(nome, assunto) {
  mkdirSync(join(fila, nome));
  writeFileSync(join(fila, nome, "LEIA.txt"), `ASSUNTO\n${assunto}\n\nONDE PAROU\nFalta pouco em ${casa}/Brain/notas.md.\n\nMODELO E ESFORÇO PARA ABRIR\nClaude: Opus 4.8, esforço alto.\n`);
  writeFileSync(join(fila, nome, "prompt.txt"), `Siga com ${assunto}. ${SEGREDO}\n`);
}

const parte = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const chave = `${parte({ alg: "none" })}.${parte({ sub: "p-lia", exp: Math.floor(Date.now() / 1000) + 3600 })}.prova`;
const TOKEN = ["nvos", "m", "inventado-na-prova"].join("_");
const linhas = [{ id: "l-1", slug: "ATELIE", kind: "CASA", nome: "Ateliê", markKey: "atelie", papel: "ADMIN" }];

/** O Tenancy de mentira: os pedidos, e tudo o que chegou às rotas deles. */
const t = { pedidos: [], chamadas: [], cadastro: null, fora: false, segurar: false, mente: null, cabecalhos: [], janela: [] };
const do_ = (titulo) => t.pedidos.find((p) => p.corpo.titulo === titulo);
const quantas = (oque, id = "") => t.chamadas.filter((c) => c.oque === oque && c.rota.includes(id)).length;
const visto = (p) => ({ id: p.id, chave: p.corpo.chave, estado: p.estado, venceEm: new Date(Date.now() + 1_800_000).toISOString(), decididoEm: null, abertoEm: null });
/** Ao mandar e ao abrir, também o que a pessoa lê. */
const lido = (p) => ({ ...visto(p), modo: p.corpo.modo, impressao: createHash("sha256").update([p.corpo.titulo, p.corpo.porque, p.corpo.modelo, p.corpo.modo].join("\n")).digest("hex") });
function responder(metodo, rota, corpo, cabecalhos) {
  const ok = (data, status = 200) => [status, { data, message: "ok" }];
  if (rota === "/auth/login") return ok({ token: chave });
  if (rota === "/auth/me") return ok({ id: "p-lia", name: "Lia Pereira", email: "lia@exemplo.invalid", role: "ADMIN", casaAccess: true, linhas });
  if (rota === "/lines/minhas") return ok(linhas);
  if (rota === "/os/me/maquinas" && metodo === "POST") {
    t.chamadas.push({ oque: "cadastro", rota, em: Date.now() });
    t.cadastro = corpo;
    return ok({ maquina: { id: "m-1", name: corpo.name, status: "ATIVA", papel: "PESSOAL" }, token: TOKEN }, 201);
  }
  if (!rota.startsWith("/os/esta-maquina/sessoes")) return [404, { message: "Not Found" }];
  const [, , , , id, acao] = rota.split("/");
  t.chamadas.push({ oque: acao ?? (metodo === "GET" ? "perguntar" : "mandar"), rota, em: Date.now(), corpo });
  if (cabecalhos["x-maquina-token"] !== TOKEN || cabecalhos.authorization !== `Bearer ${chave}`) return [403, { message: "sem as duas provas" }];
  if (metodo === "GET") return ok({ pedidos: t.pedidos.map(visto), lidoEm: new Date().toISOString() });
  if (!id) {
    const campos = Object.keys(corpo).sort().join();
    if (campos !== "chave,modelo,modo,porque,titulo" || corpo.titulo.length > 120 || corpo.porque.length > 300) return [400, { message: "campo fora do contrato" }];
    let p = t.pedidos.find((x) => x.corpo.chave === corpo.chave);
    if (!p) t.pedidos.push((p = { id: crypto.randomUUID(), estado: "ESPERANDO", corpo }));
    return ok(lido(p));
  }
  const p = t.pedidos.find((x) => x.id === id);
  if (!p) return [404, {}];
  if (acao === "abrir" ? p.estado !== "APROVADO" : p.estado !== "APROVADO" && p.estado !== "ESPERANDO") return [409, { statusCode: 409, code: "SESSAO_PEDIDA_JA_RESOLVIDA", estado: p.estado }];
  p.estado = acao === "abrir" ? "ABERTO" : "VENCIDO";
  return ok(acao === "abrir" ? { ...lido(p), ...t.mente } : visto(p));
}
const servidor = createServer((q, r) => {
  let texto = "";
  q.on("data", (p) => (texto += p)).on("end", () => {
    const rota = q.url.replace("/api/v1", "");
    // O Tenancy web de mentira, para a janela de dentro do app: a entrada, e uma página que cai no login.
    if (q.url.startsWith("/web/") || q.url.startsWith("/login")) {
      t.janela.push({ rota: q.url, nome: q.headers["user-agent"] ?? "" });
      if (q.url === "/web/cai") return r.writeHead(302, { location: "/login?de=web" }).end();
      return r.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>x</title><p>web</p>");
    }
    t.cabecalhos.push(q.headers);
    if (t.fora) return q.socket.destroy();
    const [status, corpo] = responder(q.method, rota, texto ? JSON.parse(texto) : null, q.headers);
    // O pedido de abrir chegou, e a resposta nunca volta.
    if (t.segurar && rota.endsWith("/abrir")) return;
    r.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(corpo));
  });
});
const portaDoServidor = await new Promise((pronto) => servidor.listen(0, "127.0.0.1", () => pronto(servidor.address().port)));
mkdirSync(join(casa, ".config/novasce"), { recursive: true });
writeFileSync(join(casa, ".config/novasce/tenancy.json"), JSON.stringify({ api: `http://127.0.0.1:${portaDoServidor}/api/v1` }));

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
async function digitar(campo, valor) {
  const id = Object.values(await http("POST", `/session/${s}/element`, { using: "css selector", value: `input[name=${campo}]` }))[0];
  await http("POST", `/session/${s}/element/${id}/value`, { text: valor });
}

const recado = () => js(`return document.querySelector(".pe-da-janela")?.textContent ?? "";`);
const avisoDaChave = () => js(`return document.querySelector("[data-regiao=aviso-de-longe]")?.textContent ?? "";`);
const linha = (nome) => js(`const c = [...document.querySelectorAll("[data-pasta]")].find((x) => x.dataset.pasta.endsWith("/" + arguments[0])); return c?.querySelector("[data-regiao=de-longe]")?.textContent ?? null;`, nome);
/** A foto com o cartão no meio da janela. */
const fotoDo = async (nome, arquivo) => {
  await js(`[...document.querySelectorAll("[data-pasta]")].find((x) => x.dataset.pasta.endsWith("/" + arguments[0]))?.scrollIntoView({ block: "center" });`, nome);
  await espera(200);
  await foto(arquivo);
};
const noCartao = (nome, rotulo) => ate(`${rotulo} em ${nome}`, () => js(`const c = [...document.querySelectorAll("[data-pasta]")].find((x) => x.dataset.pasta.endsWith("/" + arguments[0])); const b = [...(c?.querySelectorAll("button") ?? [])].find((x) => x.textContent.trim() === arguments[1] && !x.disabled); if (b) b.click(); return !!b;`, nome, rotulo));
/** A volta do relógio já, com a pergunta: é o que o app faz quando a rede volta. */
const jaVolta = () => js(`window.dispatchEvent(new Event("online"));`);
const relerAFila = () => js(`window.dispatchEvent(new Event("focus"));`);
const voltas = async (n) => {
  for (let i = 0; i < n; i++) {
    await jaVolta();
    await espera(350);
  }
};
/** Os processos da CLI de mentira e os do app, só os desta casa. */
const processos = (serve) => readdirSync("/proc").filter((p) => /^\d+$/.test(p)).filter((p) => {
  try {
    return serve(p) && readFileSync(`/proc/${p}/environ`, "utf8").split("\0").includes(`HOME=${casa}`);
  } catch {
    return false;
  }
});
const clis = () => processos((p) => readFileSync(`/proc/${p}/cmdline`, "utf8").split("\0").some((a) => a === join(casa, ".local/bin/claude")));
const apps = () => processos((p) => readlinkSync(`/proc/${p}/exe`).endsWith("/novasce-tenancy"));
/** Todo arquivo da casa em que um texto aparece. */
const ondeEsta = (texto, pasta = casa) =>
  readdirSync(pasta, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).filter((a) => readFileSync(a).includes(texto)).map((a) => a.slice(casa.length + 1));
const abrirApp = async () => {
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: join(raiz, "target/debug/novasce-tenancy"), args: [] } } } })).sessionId;
};
const paraContinuar = async () => {
  await clicar("Para continuar");
  await relerAFila();
};
/** Nasce, vai ao Tenancy e aparece na fila. */
const comUm = async (nome, assunto) => {
  nasce(nome, assunto);
  await ate(`${assunto} no Tenancy`, async () => (await voltas(1), do_(assunto)));
  await paraContinuar();
  await ate(`a linha de ${assunto}`, async () => (await linha(nome))?.startsWith("Espera o seu sim"));
};

try {
  nasce("2026-12-30 De antes", "O de antes");
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  await abrirApp();
  await ate("a tela de entrar", () => ha("input[name=email]"));
  await js(`localStorage.setItem("tenancy.escolhas", JSON.stringify({ modoAvancado: true, tema: "claro", caraNova: true })); location.reload();`);
  await espera(800);
  await ate("a tela de entrar de novo", () => ha("input[name=email]"));
  await digitar("email", "lia@exemplo.invalid");
  await digitar("senha", "senha-inventada-na-prova");
  await js(`document.querySelector("form button[type=submit], form .primario").click();`);
  await ate("o menu", () => ha('[data-regiao=faixa]'));
  await espera(500);

  // 1. Desligada.
  nasce("2026-12-31 Calado", "O calado");
  await voltas(6);
  await clicar("Ajustes");
  await clicar("A sua IA");
  const INTERRUPTOR = "Deixar aprovar pelo Tenancy";
  const marcada = () => js(`return [...document.querySelectorAll("[role=switch]")].find((b) => b.textContent.includes("Deixar aprovar pelo Tenancy"))?.getAttribute("aria-checked");`);
  passa("nasce desligada, e sem ela nenhuma chamada sai", (await marcada()) === "false" && t.chamadas.length === 0, `${t.chamadas.length} chamadas`);
  await js(`document.querySelector("[data-regiao=abrir-de-longe]").scrollIntoView({ block: "center" });`);
  const altura = () => js(`const r = document.querySelector("[data-regiao=abrir-de-longe]").getBoundingClientRect(); return [r.top, r.height].join();`);
  const antes = await altura();
  await foto("1-a-chave-desligada");

  // 2. Ligar.
  await clicar(INTERRUPTOR);
  await ate("a chave ligada", async () => (await avisoDaChave()).startsWith("Ligada"));
  await foto("2-a-chave-ligada");
  const reserva = join(casa, ".local/state/novasce/tenancy-maquina");
  passa("ligar cadastra com nome inventado, e a página não se mexe", /^tenancy-[0-9a-f]{12}$/.test(t.cadastro?.hostname) && t.cadastro.name === "Computador com Linux" && (await altura()) === antes, JSON.stringify(t.cadastro));
  const comToken = ondeEsta(TOKEN);
  passa("o token só está no cofre (aqui, a reserva 0600)", comToken.join() === reserva.slice(casa.length + 1) && (statSync(reserva).mode & 0o777) === 0o600, comToken.join());
  await voltas(4);
  passa("o que já estava na fila não sai", quantas("mandar") === 0);

  // 3. Mandar, no ritmo do relógio do app.
  const nasceuEm = Date.now();
  nasce("2026-12-31 Vitrine", "A vitrine");
  await ate("o pedido no Tenancy", () => do_("A vitrine"), 50_000);
  const saiu = JSON.stringify(t.chamadas.map((c) => c.corpo ?? null));
  passa("o pedido novo vai sozinho", quantas("mandar") === 1, `${((Date.now() - nasceuEm) / 1000).toFixed(1)} s depois de nascer`);
  passa("sai o título e o porquê; não saem o texto, o caminho nem a pasta", ![SEGREDO, casa, "Brain", "2026-12-31"].some((x) => saiu.includes(x)), JSON.stringify({ ...do_("A vitrine").corpo, chave: "…" }));
  await paraContinuar();
  await ate("a linha do cartão", async () => (await linha("2026-12-31 Vitrine"))?.startsWith("Espera o seu sim"));
  await fotoDo("2026-12-31 Vitrine", "3-espera-o-sim");

  // 4. Ouvir, no ritmo do contrato.
  const n0 = quantas("perguntar");
  await ate("duas perguntas", () => quantas("perguntar") >= n0 + 2, 50_000);
  const vezes = t.chamadas.filter((c) => c.oque === "perguntar").map((c) => c.em).slice(-2);
  passa("pergunta a cada 15 segundos", Math.abs(vezes[1] - vezes[0] - 15_000) < 1_500, `${vezes[1] - vezes[0]} ms`);

  // 5. O sim abre, uma vez.
  do_("A vitrine").estado = "APROVADO";
  await ate("a IA com o pedido", async () => (await voltas(1), existsSync(join(casa, "pedido.txt"))));
  await voltas(6);
  const argumentos = readFileSync(join(casa, "argumentos.txt"), "utf8").split("\n").join(" ");
  passa("o sim abre uma sessão, uma vez só", clis().length === 1 && quantas("abrir") === 1 && do_("A vitrine").estado === "ABERTO", `${clis().length} sessão, ${quantas("abrir")} pedido de abrir`);
  passa("no modo que o pedido dizia: pergunta antes", argumentos.includes("--permission-mode manual") && do_("A vitrine").corpo.modo === "SUPERVISIONADO", argumentos);
  passa("a IA recebe o texto inteiro, e a pasta vai para continuados", readFileSync(join(casa, "pedido.txt"), "utf8").includes(SEGREDO) && existsSync(join(feitos, "2026-12-31 Vitrine")));
  await ate("o recado", async () => (await recado()).includes("teve o seu sim"));
  await foto("4-abriu-pelo-sim");

  // 5b. O Tenancy diz que a pessoa leu outro modo.
  await comUm("2026-12-31 Verniz", "O verniz");
  t.mente = { modo: "AUTONOMO" };
  do_("O verniz").estado = "APROVADO";
  await ate("o que não confere", async () => (await voltas(1), (await recado()).includes("não confere")));
  await voltas(3);
  t.mente = null;
  passa("o modo que voltou não é o que foi: gasta, não abre, e diz", clis().length === 1 && quantas("abrir", do_("O verniz").id) === 1 && (await linha("2026-12-31 Verniz")).startsWith("Não confere"), await recado());
  await fotoDo("2026-12-31 Verniz", "9-nao-confere");
  // O recado de erro fica à vista até a pessoa fechar.
  await clicar("Entendi");

  // 6. Recusado e vencido.
  await comUm("2026-12-31 Cartaz", "O cartaz");
  do_("O cartaz").estado = "RECUSADO";
  await ate("a recusa", async () => (await voltas(1), (await recado()).includes("foi recusado no Tenancy")));
  passa("recusado some com o porquê, e nada abre", (await linha("2026-12-31 Cartaz")).startsWith("Recusado no Tenancy") && clis().length === 1, await recado());
  await fotoDo("2026-12-31 Cartaz", "5-recusado");
  await comUm("2026-12-31 Etiqueta", "A etiqueta");
  do_("A etiqueta").estado = "VENCIDO";
  await ate("o prazo", async () => (await voltas(1), (await recado()).includes("venceu")));
  passa("vencido some com o porquê, e nada abre", (await linha("2026-12-31 Etiqueta")).startsWith("Venceu no Tenancy") && clis().length === 1, await recado());
  await fotoDo("2026-12-31 Etiqueta", "6-venceu");

  // 7. O clique daqui chega primeiro.
  await comUm("2026-12-31 Moldura", "A moldura");
  await noCartao("2026-12-31 Moldura", "Abrir…");
  await noCartao("2026-12-31 Moldura", "Abrir");
  await ate("a segunda sessão", () => clis().length === 2);
  await ate("o Tenancy saber", () => do_("A moldura").estado === "VENCIDO");
  do_("A moldura").estado = "APROVADO";
  await voltas(5);
  passa("o clique daqui abre, o Tenancy fica sabendo, e o sim atrasado não abre outra", clis().length === 2 && quantas("abrir", do_("A moldura").id) === 0);

  // 8. Sem rede.
  t.fora = true;
  nasce("2026-12-31 Caderno", "O caderno");
  nasce("2026-12-31 Papel", "O papel");
  await voltas(4);
  await paraContinuar();
  await ate("a linha sem rede", async () => (await linha("2026-12-31 Caderno"))?.startsWith("Ainda não chegou"));
  await fotoDo("2026-12-31 Caderno", "7-sem-rede");
  await noCartao("2026-12-31 Caderno", "Abrir…");
  await noCartao("2026-12-31 Caderno", "Abrir");
  await ate("a terceira sessão", () => clis().length === 3);
  await ate("o pedido do caderno entregue", () => existsSync(join(feitos, "2026-12-31 Caderno")));
  t.fora = false;
  await ate("o papel no Tenancy", async () => (await voltas(1), do_("O papel")));
  await voltas(3);
  const papeis = t.pedidos.filter((p) => p.corpo.titulo === "O papel").length;
  passa("sem rede o clique abre; quando ela volta, o outro pedido vai uma vez e o que já abriu não vai", papeis === 1 && !do_("O caderno") && clis().length === 3);

  // 9. O app morre entre gastar o pedido e abrir, com outro pedido ainda esperando o sim.
  await comUm("2026-12-31 Tinta", "A tinta");
  t.segurar = true;
  do_("O papel").estado = "APROVADO";
  await ate("o pedido de abrir", async () => (await js(`window.dispatchEvent(new Event("online"));`), quantas("abrir", do_("O papel").id)));
  for (const p of [...clis(), ...apps()]) process.kill(Number(p), "SIGKILL");
  await ate("o app cair", () => apps().length === 0);
  await http("DELETE", `/session/${s}`).catch(() => {});
  t.segurar = false;
  await espera(500);
  do_("O papel").estado = "APROVADO";
  do_("A tinta").estado = "APROVADO";
  await abrirApp();
  await ate("o app de novo", () => ha('[data-regiao=faixa]'));
  await espera(800);
  await voltas(6);
  await paraContinuar();
  await ate("a linha do que não abriu", async () => (await linha("2026-12-31 Papel"))?.startsWith("Teve o seu sim"));
  passa("o app que morreu no meio não abre ao voltar, e o pedido segue na fila", clis().length === 0 && quantas("abrir", do_("O papel").id) === 1 && existsSync(join(fila, "2026-12-31 Papel")), await linha("2026-12-31 Papel"));
  await fotoDo("2026-12-31 Papel", "8-depois-da-queda");
  passa("o que esperava o sim quando o app fechou não abre mais de longe, e sai do Tenancy", quantas("abrir", do_("A tinta").id) === 0 && do_("A tinta").estado === "VENCIDO" && (await linha("2026-12-31 Tinta")).startsWith("O aplicativo fechou") && existsSync(join(fila, "2026-12-31 Tinta")), await linha("2026-12-31 Tinta"));
  await fotoDo("2026-12-31 Tinta", "10-o-app-fechou");

  // 10. Desligar.
  await comUm("2026-12-31 Oficina", "A oficina");
  await clicar("Ajustes");
  await clicar("A sua IA");
  await clicar(INTERRUPTOR);
  await ate("o retirar", () => do_("A oficina").estado === "VENCIDO");
  const depois = t.chamadas.length;
  do_("A oficina").estado = "APROVADO";
  nasce("2026-12-31 Tarde", "O tarde");
  await voltas(6);
  passa("desligar tira o pedido do Tenancy; depois nada sai e nada abre", (await marcada()) === "false" && t.chamadas.length === depois && clis().length === 0, `${t.chamadas.length - depois} chamadas depois`);

  // 11. Quem o app diz que é, e a janela do Tenancy web dentro dele.
  const nomes = [...new Set(t.cabecalhos.map((c) => c["user-agent"]))];
  passa("todo pedido à API diz que é o aplicativo, com o sistema e a versão, e nenhum imita o login do web", nomes.length === 1 && /^novasce-tenancy-linux\/\d+\.\d+\.\d+$/.test(nomes[0]) && !t.cabecalhos.some((c) => "x-tenancy-client-ip" in c || "x-tenancy-client-ua" in c), `${t.cabecalhos.length} pedidos, ${nomes.join()}`);
  const naJanela = (caminho) => js(`window.__TAURI_INTERNALS__.invoke("abrir_agentes", { endereco: arguments[0] });`, `http://127.0.0.1:${portaDoServidor}${caminho}`);
  await naJanela("/web/entrar");
  await ate("a janela do web", () => t.janela.some((j) => j.rota === "/web/entrar"));
  const daJanela = t.janela[0].nome;
  passa("a janela do web dentro do app se apresenta como o aplicativo, não como um navegador", /^novasce-tenancy-linux\/\S+ /.test(daJanela) && !daJanela.startsWith("Mozilla/"), daJanela);
  await naJanela("/login?de=direto");
  await naJanela("/web/cai");
  await ate("a página que cai no login", () => t.janela.some((j) => j.rota === "/web/cai"));
  await espera(800);
  passa("o login do web não abre dentro do app, nem por desvio", !t.janela.some((j) => j.rota.startsWith("/login")), t.janela.map((j) => j.rota).join());
  const comTexto = ondeEsta(SEGREDO).filter((a) => !a.startsWith("Brain/") && a !== "pedido.txt");
  passa("o texto do pedido não ficou guardado fora da pasta dele", comTexto.length === 0, comTexto.join());
  await http("DELETE", `/session/${s}`);
} catch (e) {
  passa("a prova correu até o fim", false, e.message);
  await foto("falha").catch(() => {});
} finally {
  for (const p of clis()) process.kill(Number(p), "SIGKILL");
  driver.kill();
  servidor.closeAllConnections();
  servidor.close();
  rmSync(casa, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(`${resultados.filter(Boolean).length} de ${resultados.length}`);
process.exit(resultados.every(Boolean) ? 0 : 1);
