#!/usr/bin/env node
// Uma conversa de mentira para a prova de dentro da sessão: escreve como o Claude Code
// (o pedido, a fala, as etapas, a caixa e o rodapé), pede licença quando está no modo que
// pergunta, troca de modo no Shift+Tab e mexe em arquivos de verdade na pasta.
// Em $HOME: `conversa.txt` tem cada linha que ela escreveu, `teclas.txt` cada troca de modo,
// `tamanhos.txt` cada tamanho de terminal, e `argumentos.txt` como ela abriu, uma linha por vez.
// Com `$HOME/modos.json` ({ ciclo, partida, status }), ela abre noutro ciclo de modos e com a linha
// de status da pessoa (true ou o texto dela), que tira a dica dos atalhos do rodapé; `modo.txt` diz
// em que modo está. Com `versao`, responde essa no --version; a partir da 2.1.203 a CLI de verdade
// escreve a marca também no modo que pergunta, e é `diz` que liga isso aqui.
// Com `calaEm`, ela para de escrever o modo a partir dessa troca; com `voltaEm` (ms), volta depois.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const casa = process.env.HOME;
const doArquivo = existsSync(`${casa}/modos.json`) ? JSON.parse(readFileSync(`${casa}/modos.json`, "utf8")) : {};
if (args[0] === "--version" || args[0] === "--help") {
  console.log(args[0] === "--version" ? (doArquivo.versao ?? "9.9.9") : "--model --effort --continue --permission-mode");
  process.exit();
}
const brain = `${casa}/Brain`;
const anotar = (arquivo, texto) => appendFileSync(`${casa}/${arquivo}`, `${texto}\n`);
const tamanho = () => anotar("tamanhos.txt", `${process.stdout.columns}x${process.stdout.rows}`);
anotar("argumentos.txt", args.join(" ") || "(nada)");
tamanho();

const RODAPES = {
  antes: doArquivo.diz ? "  ⏸ manual mode on" : doArquivo.status ? null : "  ? for shortcuts",
  segue: "  ⏵⏵ accept edits on (shift+tab to cycle)",
  "so-planeja": "  ⏸ plan mode on (shift+tab to cycle)",
  "nunca-pergunta": "  ⏵⏵ bypass permissions on (shift+tab to cycle)",
  auto: "  ⏵⏵ auto mode on (shift+tab to cycle)",
};
const DELA = doArquivo.status === true ? "lia, Ateliê de exemplo" : doArquivo.status;
const CICLO = doArquivo.ciclo ?? ["antes", "segue", "so-planeja"];
let modo = Math.max(0, CICLO.indexOf(doArquivo.partida));
let trocas = 0;
let calada = false;
// Calada, ela não escreve o modo; a linha de status é da pessoa, e continua.
const noRodape = () => [DELA && `  ${DELA}`, calada ? null : RODAPES[CICLO[modo]]].filter(Boolean);
const anotarModo = () => writeFileSync(`${casa}/modo.txt`, CICLO[modo]);
anotarModo();
let caixa = "";
let embaixo = 0;
let daCaixa = [];
let pergunta = null;
let vez = 0;

const limpar = () => {
  process.stdout.write(`${embaixo > 1 ? `\u001b[${embaixo - 1}A` : ""}\r\u001b[J`);
  embaixo = 0;
};
function rodape() {
  const borda = "─".repeat(process.stdout.columns);
  const linhas = pergunta ? pergunta.linhas : [borda, `❯ ${caixa}`, borda, ...noRodape()];
  process.stdout.write(linhas.join("\r\n"));
  daCaixa = linhas;
  embaixo = linhas.length;
}
/** Quebra por palavra, como a CLI faz, antes de o terminal quebrar. */
function quebrar(texto, recuo) {
  const cabe = process.stdout.columns - 4;
  const linhas = [];
  for (const palavra of texto.split(" ")) {
    const ultima = linhas[linhas.length - 1];
    if (ultima !== undefined && `${ultima} ${palavra}`.length <= cabe) linhas[linhas.length - 1] += ` ${palavra}`;
    else linhas.push(linhas.length ? recuo + palavra : palavra);
  }
  return linhas;
}
function dizer(...linhas) {
  limpar();
  for (const l of [...linhas, ""]) {
    anotar("conversa.txt", l);
    process.stdout.write(`${l}\r\n`);
  }
  rodape();
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const etapa = (titulo, ...resultado) => dizer(`● ${titulo}`, `  ⎿  ${resultado[0]}`, ...resultado.slice(1).map((l) => `     ${l}`));

async function licenca(arquivo) {
  if (CICLO[modo] === "segue") return true;
  const largo = 60;
  const linha = (t) => `│ ${t.padEnd(largo)} │`;
  const sim = new Promise((r) => {
    pergunta = {
      responder: r,
      linhas: [`╭${"─".repeat(largo + 2)}╮`, linha("Edit file"), linha(""), linha(`  ${arquivo}`), linha(""), linha("Do you want to make this edit?"), linha("❯ 1. Yes"), linha("  2. Yes, and don't ask again this session"), linha("  3. No, and tell Claude what to do differently (esc)"), `╰${"─".repeat(largo + 2)}╯`],
    };
  });
  anotar("licencas.txt", arquivo);
  limpar();
  rodape();
  const ok = await sim;
  pergunta = null;
  return ok;
}

async function trabalhar(pedido) {
  vez += 1;
  const pagina = `pagina-${vez}.html`;
  dizer(...quebrar(`> ${pedido}`, "  "));
  dizer(...quebrar("● Vou ler as notas da pasta, montar a página e deixar a mensagem pronta para você mandar quando quiser, sem publicar nada por conta própria.", "  "));
  await espera(150);
  etapa("Read(notas.md)", "Read 18 lines");
  etapa("Bash(npm test)", "3 testes passaram", "… +12 lines (ctrl+o to expand)");
  if (!(await licenca(pagina))) return dizer("● Certo, não mudei nada.");
  writeFileSync(`${process.cwd()}/${pagina}`, "<p>exemplo</p>\n");
  etapa(`Write(${pagina})`, `Wrote 1 line to ${pagina}`);
  for (const [fila, nome, arquivo] of [["envios/a-enviar", `2026-12-31 Ana Luz - a página ${vez}`, "mensagem.txt"], ["continuar/a-continuar", `2026-12-31 Ateliê - a página ${vez}`, "LEIA.txt"]]) {
    mkdirSync(`${brain}/${fila}/${nome}`, { recursive: true });
    writeFileSync(`${brain}/${fila}/${nome}/${arquivo}`, "ONDE PAROU\nExemplo.\n");
  }
  await espera(150);
  dizer(
    ...quebrar(`● A página ${vez} está pronta, com o nome inteiro do ateliê e os dias em que ele abre, e a mensagem para a Ana Luz espera você nos envios.`, "  "),
    "",
    "  - a página: " + pagina,
    "  - o que falta: escolher a foto",
  );
}

process.stdin.setRawMode(true);
process.stdin.setEncoding("utf8");
process.stdout.on("resize", () => {
  tamanho();
  // O terminal já quebrou as linhas de baixo na largura nova: apaga todas e desenha de novo.
  embaixo = daCaixa.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / process.stdout.columns)), 0);
  limpar();
  rodape();
});
process.stdout.write("\u001b[?2004h");
dizer("Claude Code de mentira");
process.stdin.on("data", (d) => {
  if (d.includes("\u0003")) process.exit(0);
  if (d === "\u001b[Z") {
    anotar("teclas.txt", "shift+tab");
    modo = (modo + 1) % CICLO.length;
    anotarModo();
    if (++trocas === doArquivo.calaEm) {
      calada = true;
      if (doArquivo.voltaEm)
        setTimeout(() => {
          limpar();
          calada = false;
          rodape();
        }, doArquivo.voltaEm);
    }
  } else if (pergunta) {
    if (/^[13]/.test(d)) pergunta.responder(d[0] === "1");
    return;
  } else if (d.startsWith("\u001b[200~")) {
    // A colagem marcada entra na caixa inteira, com as quebras, e não envia.
    caixa += d.slice(6).split("\u001b[201~")[0].replace(/\r/g, " ");
  } else if (/[\r\n]$/.test(d)) {
    const pedido = (caixa + d.slice(0, -1)).trim();
    caixa = "";
    if (pedido) return void trabalhar(pedido);
  } else caixa += d.replace(/[\u0000-\u001f]/g, "");
  limpar();
  rodape();
});
