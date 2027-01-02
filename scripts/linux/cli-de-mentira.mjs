#!/usr/bin/env node
// Uma CLI de IA de mentira para as provas do Linux: pede a colagem marcada, desenha
// a caixa livre, segura o que foi colado e, no Enter, grava o pedido em
// $HOME/pedido.txt. Os argumentos com que abriu ficam em $HOME/argumentos.txt.
import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args[0] === "--version") {
  console.log("9.9.9");
  process.exit();
}
if (args[0] === "--help") {
  console.log(`--model --effort --continue\n  --permission-mode <mode>  (choices: "acceptEdits", "auto", "manual", "plan")`);
  process.exit();
}
const casa = process.env.HOME;
writeFileSync(`${casa}/argumentos.txt`, args.join("\n"));
const borda = "─".repeat(40);
const desenhar = (caixa) => process.stdout.write(`\u001b[2J\u001b[HClaude Code de mentira\r\n${borda}\r\n❯ ${caixa}\r\n${borda}\r\n  ? for shortcuts`);
process.stdin.setRawMode(true);
process.stdin.setEncoding("utf8");
process.stdout.write("\u001b[?2004h");
desenhar("");
let chegou = "";
process.stdin.on("data", (d) => {
  chegou += d;
  if (chegou.includes("\u0003")) process.exit(0);
  const m = /^\u001b\[200~([^]*)\u001b\[201~(\r?)$/.exec(chegou);
  if (!m) return;
  if (!m[2]) return desenhar("[Pasted text #1]");
  writeFileSync(`${casa}/pedido.txt`, m[1].replace(/\r/g, "\n"));
  chegou = "";
  desenhar("");
});
