// A prova de responder do Agora no app de verdade, no Linux. Com a cara nova desligada, nenhum botão de
// responder e nenhuma leitura de folga nem de enquete. Com ela ligada: a folga, a enquete e a entrega saem uma
// vez, dez segundos depois do toque, e quem lê o mesmo servidor (como a web) já as vê respondidas;
// Desfazer não manda nada, e a volta que não chega vira dúvida. Servidor falso neste computador,
// casa temporária. Precisa do mesmo que o `p3-app.mjs`.
//
//   xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/responder-app.mjs <pasta das fotos>
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fotos = resolve(process.argv[2] ?? join(tmpdir(), "responder-fotos"));
const PORTA = Number(process.env.PORTA ?? 4459);
const casa = mkdtempSync(join(tmpdir(), "casa da Lia "));
mkdirSync(fotos, { recursive: true });
mkdirSync(join(casa, "Brain"), { recursive: true });

const parte = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const chave = `${parte({ alg: "none" })}.${parte({ sub: "p-lia", exp: Math.floor(Date.now() / 1000) + 3600 })}.prova`;
const linhas = [{ id: "l-1", slug: "ATELIE", kind: "CASA", nome: "Ateliê", markKey: "atelie", papel: "ADMIN" }];
const dia = (n) => `${new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)}T00:00:00.000Z`;
const folga = (id, name, kind, de, ate) => ({ id, kind, status: "PENDENTE", startsOn: dia(de), endsOn: dia(ate), days: ate - de + 1, createdAt: dia(-1), person: { id: `g-${id}`, name } });
const folgas = [folga("f-1", "Rui Prado", "FOLGA", 7, 8), folga("f-2", "Ana Luz", "FERIAS", 20, 29), folga("f-3", "Bia Reis", "PROVAS", 12, 12)];
const opcoes = [{ id: "o1", label: "Na sede" }, { id: "o2", label: "Na praia" }];
const enquete = { id: "e-1", title: "Onde vai ser o encontro?", intro: null, status: "open", createdBy: { id: "p-ana", name: "Ana Luz" }, createdAt: dia(-1), closesAt: dia(3), isParticipant: true };
let minha = null;
const cartao = { id: "t-1", title: "Página de contato", kind: "FEATURE", status: "REVIEW", archived: false, sourceKey: null, reviewSentAt: dia(-1), product: { line: { slug: "ATELIE" } } };
const fatura = { ...cartao, id: "t-2", title: "Cobrar a fatura vencida", sourceKey: "invoice_overdue:1" };

const gravou = [];
const lidas = [];
let engolir = false;
/** O que a API responde, com memória: o app e quem confere pela web leem daqui. */
function responder(metodo, rota, corpo) {
  if (metodo === "GET") {
    lidas.push(rota);
    const f = folgas.find((x) => rota === `/absences/${x.id}`);
    if (f) return { ausencia: f, podeDecidir: f.status === "PENDENTE" };
    return {
      "/auth/me": { id: "p-lia", name: "Lia Pereira", email: "lia@exemplo.invalid", role: "ADMIN", casaAccess: true, fechaEmFeito: "todas", linhas },
      "/lines/minhas": linhas,
      "/hoje/fecho": { dia: dia(0).slice(0, 10), itens: [{ id: "dinheiro", titulo: "A fila da semana", texto: "fica: 2 pagamentos vencem hoje" }] },
      "/absences/pending": folgas.filter((x) => x.status === "PENDENTE"),
      "/team-polls": [{ ...enquete, questionCount: 1, myAnswerAt: minha && dia(0) }],
      "/team-polls/e-1": { ...enquete, canAnswer: true, myAnswer: minha && { answers: minha }, config: { context: [], questions: [{ id: "q1", kind: "single", title: enquete.title, options: opcoes }] } },
      "/tasks": [cartao, fatura].filter((c) => c.status === "REVIEW"),
      "/tasks/t-1": cartao,
      "/tasks/review/blocos": { devolvidos: [] },
    }[rota];
  }
  if (rota === "/auth/login") return { token: chave };
  gravou.push(`${metodo} ${rota} ${JSON.stringify(corpo)}`);
  const f = folgas.find((x) => rota === `/absences/${x.id}/decide`);
  if (f) return (f.status = corpo.approve ? "APROVADA" : "RECUSADA"), f;
  if (rota === "/team-polls/e-1/answer") return (minha = corpo.answers), {};
  if (rota === "/tasks/t-1/status") return (cartao.status = corpo.status), cartao;
  return undefined;
}
const servidor = createServer((q, r) => {
  let texto = "";
  q.on("data", (p) => (texto += p)).on("end", () => {
    const data = responder(q.method, q.url.replace("/api/v1", "").split("?")[0], texto ? JSON.parse(texto) : null);
    // Gravou e a volta se perdeu no caminho.
    if (engolir && q.method === "PATCH") return q.socket.destroy();
    r.writeHead(data === undefined ? 404 : 200, { "content-type": "application/json" }).end(JSON.stringify(data === undefined ? { message: "Not Found" } : { data, message: "ok" }));
  });
});
const portaDoServidor = await new Promise((pronto) => servidor.listen(0, "127.0.0.1", () => pronto(servidor.address().port)));
const naWeb = async (rota) => (await (await fetch(`http://127.0.0.1:${portaDoServidor}/api/v1${rota}`)).json()).data;
mkdirSync(join(casa, ".config/novasce"), { recursive: true });
writeFileSync(join(casa, ".config/novasce/tenancy.json"), JSON.stringify({ api: `http://127.0.0.1:${portaDoServidor}/api/v1`, web: `http://127.0.0.1:${portaDoServidor}` }));

const env = { ...process.env, HOME: casa, XDG_DATA_HOME: join(casa, ".local/share"), WEBKIT_DISABLE_DMABUF_RENDERER: "1", LIBGL_ALWAYS_SOFTWARE: "1", NO_AT_BRIDGE: "1", TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" };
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
const clicar = (comeco) => ate(`o botão ${comeco}`, () => js(`const b = [...document.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim().startsWith(arguments[0]) && !x.disabled); if (b) b.click(); return !!b;`, comeco));
const foto = async (nome) => writeFileSync(join(fotos, `${nome}.png`), Buffer.from(await http("GET", `/session/${s}/screenshot`), "base64"));
const apoio = (item) => js(`return document.querySelector('[data-item="' + arguments[0] + '"] [role=status]')?.textContent ?? null;`, item);
async function digitar(campo, valor) {
  const id = Object.values(await http("POST", `/session/${s}/element`, { using: "css selector", value: `input[name=${campo}]` }))[0];
  await http("POST", `/session/${s}/element/${id}/value`, { text: valor });
}

try {
  await ate("o driver", () => fetch(`http://127.0.0.1:${PORTA}/status`).then(() => true, () => false));
  s = (await http("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: join(raiz, "target/debug/novasce-tenancy"), args: [] } } } })).sessionId;
  await ate("a tela de entrar", () => ha("input[name=email]"));
  await digitar("email", "lia@exemplo.invalid");
  await digitar("senha", "senha-inventada-na-prova");
  await js(`document.querySelector("form button[type=submit], form .primario").click();`);
  await ate("a lista do Agora", () => ha('[data-item="review-ATELIE"]'));
  await clicar("Ler de novo");
  await espera(1500);
  const doTime = () => lidas.filter((r) => /^\/(absences|team-polls)/.test(r));
  const deHoje = await js(`return [...document.querySelectorAll(".agora-item button")].map((b) => b.textContent).join();`);
  passa("desligada: só os botões de hoje", deHoje === "Abrir a Semana,Ver as 2" && !(await ha(".agora-respostas, .agora-responde, [data-cartao]")), deHoje);
  passa("desligada: a folga e a enquete nem são lidas", lidas.includes("/hoje/fecho") && doTime().length === 0, [...new Set(lidas)].sort().join(" "));
  await foto("1-desligada");

  const trocarDeCara = async () => {
    await clicar("Ajustes");
    await clicar("Cara nova");
    await clicar("Agora");
  };
  await trocarDeCara();
  await ate("o Agora novo", () => ha('.cn-agora [data-item="folga-f-1"]'));
  await clicar("Ver mais");

  await clicar("Aprovar: Folga de Rui Prado");
  await clicar("Recusar: Férias de Ana Luz");
  await clicar("Na praia: ");
  passa("nada sai no toque", gravou.length === 0 && (await apoio("folga-f-1")) === "Aprova em 10 segundos.", await apoio("folga-f-1"));
  await foto("2-esperando");
  await clicar("Desfazer: Férias de Ana Luz");
  await ate("as duas respostas", () => gravou.length === 2, 14_000);
  await espera(1500);
  passa("passada a espera, sai um pedido por resposta, e a desfeita não sai", gravou.join(" | ") === 'PATCH /absences/f-1/decide {"approve":true} | PUT /team-polls/e-1/answer {"answers":{"q1":"o2"}}', gravou.join(" | "));
  passa("a web já as vê respondidas", (await naWeb("/absences/f-1")).ausencia.status === "APROVADA" && (await naWeb("/team-polls/e-1")).myAnswer.answers.q1 === "o2" && (await naWeb("/absences/f-2")).ausencia.status === "PENDENTE");
  passa("e elas saíram da lista", !(await ha('[data-item="folga-f-1"], [data-item="enquete-e-1"]')) && (await ha('[data-item="folga-f-2"]')));

  const daFatura = await js(`return [...document.querySelectorAll('[data-cartao="entrega-t-2"] button, [data-item="hoje-dinheiro"] button')].map((b) => b.textContent).join();`);
  passa("o que é dinheiro só tem o botão que abre a web", daFatura === "Abrir a Semana,Abrir o cartão", daFatura);
  await clicar("Aceitar: Página de contato");
  engolir = true;
  await clicar("Aprovar: Provas de Bia Reis");
  await foto("3-dinheiro-e-aceite");
  await ate("a dúvida", async () => (await apoio("folga-f-3"))?.startsWith("Não dá para saber"), 14_000);
  await foto("4-duvida");
  passa("a volta que não chega vira dúvida, e o item fica", await ha('[data-item="folga-f-3"] [data-fase=duvida]'));
  const antes = gravou.length;
  await espera(1000);
  engolir = false;
  await clicar("Ler de novo: Provas de Bia Reis");
  await ate("a dúvida resolvida", async () => !(await ha('[data-item="folga-f-3"]')));
  passa("ler de novo resolve sem gravar outra vez", gravou.length === antes && gravou.filter((g) => g.includes("f-3")).length === 1);

  // Desligar no meio da espera: sem botão não há Desfazer, então nada sai.
  await clicar("Aprovar: Férias de Ana Luz");
  await trocarDeCara();
  await ate("a cara de hoje", () => ha('.lateral'));
  const [gravadas, lidasAntes] = [gravou.length, doTime().length];
  await clicar("Ler de novo");
  await espera(11_000);
  passa("desligar no meio da espera: nada sai, e as leituras param", gravou.length === gravadas && doTime().length === lidasAntes && !(await ha(".agora-respostas")) && folgas[1].status === "PENDENTE");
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
