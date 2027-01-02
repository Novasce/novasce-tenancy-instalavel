// Confere os JSON do autoteste de geometria (E9): nada sai do lugar, nada rola
// na horizontal, a lista de 300 só desenha o que está à vista e a lateral mantém a
// largura dela, com a cara de hoje e com a nova. Imprime um resumo por medida e sai com 1 na primeira falha.
import { readFileSync } from "node:fs";
import { basename } from "node:path";

let falhas = 0;
const linhas = [];
for (const arquivo of process.argv.slice(2)) {
  const nome = basename(arquivo, ".json");
  let s;
  try {
    s = JSON.parse(readFileSync(arquivo, "utf8").trim().split("\n").at(-1));
  } catch (e) {
    console.log(`${nome}: sem JSON (${e.message})`);
    falhas++;
    continue;
  }
  if (s.erro) {
    linhas.push(`${nome}: FALHA`, `  erro: ${s.erro}`);
    falhas++;
    continue;
  }
  conferir(nome, s, () => 228);
  if (s.caraNova) conferir(`${nome}, cara nova`, s.caraNova, (largura) => (largura <= 1100 ? 228 : 254));
  else {
    linhas.push(`${nome}: FALHA`, "  o roteiro não correu com a cara nova");
    falhas++;
  }
}

function conferir(nome, s, lateral) {
  const problemas = [];
  if (s.maiorDeslocamento !== 0) {
    const mexeram = (s.acoes ?? []).filter((a) => a.maior > 0).map((a) => `${a.nome} (${a.maior} px: ${a.mexeram.join(", ")})`);
    problemas.push(`deslocamento ${s.maiorDeslocamento} px em ${mexeram.join("; ")}`);
  }
  if (s.rolagemHorizontal) problemas.push("rolagem horizontal");
  if (!(s.lista300?.linhasDesenhadas > 0 && s.lista300.linhasDesenhadas < 60)) problemas.push(`lista de 300 desenhou ${s.lista300?.linhasDesenhadas} linhas`);
  if (s.lista300 && Math.abs(s.lista300.larguraDaLateral - lateral(s.janela?.largura)) > 0.5) problemas.push(`lateral com ${s.lista300.larguraDaLateral} px`);
  // No mínimo, 200 px em toda janela; no máximo, a lateral cede até a página ter o espaço que o desenho dela pede.
  const [minima, maxima] = s.arrastada ?? [];
  if (!maxima) problemas.push("a lateral não foi medida no mínimo e no máximo");
  else {
    if (minima.lateral !== 200) problemas.push(`lateral no mínimo com ${minima.lateral} px`);
    const daPagina = s.janela.largura <= 1100 ? 796 : 1101 - lateral(1101);
    if (maxima.lateral > 420 || maxima.pagina < daPagina - 0.5 || (maxima.lateral < 420 && Math.abs(maxima.pagina - daPagina) > 0.5)) problemas.push(`lateral no máximo com ${maxima.lateral} px, e a página com ${maxima.pagina}`);
    for (const m of [minima, maxima]) if (m.passaram.length) problemas.push(`com a lateral de ${m.lateral} px, passaram da largura: ${m.passaram.join(", ")}`);
  }
  if (s.lista300?.paginaRolou) problemas.push("a página rolou com a lista");
  const [, l, a] = /^(\d+)x(\d+)/.exec(nome) ?? [];
  if (l && (Math.abs(s.janela?.largura - Number(l)) > 1 || Math.abs(s.janela?.altura - Number(a)) > 1)) problemas.push(`área de ${s.janela?.largura}×${s.janela?.altura}, pedida ${l}×${a}`);
  linhas.push(`${nome}: ${problemas.length ? "FALHA" : "ok"} · janela ${s.janela?.largura}×${s.janela?.altura} · escala ${s.escala} · terminal 10.000 linhas em ${s.terminal10k?.ms} ms · ${s.acoes?.length ?? 0} ações`);
  for (const p of problemas) linhas.push(`  ${p}`);
  falhas += problemas.length ? 1 : 0;
}
console.log(linhas.join("\n"));
process.exit(falhas ? 1 : 0);
