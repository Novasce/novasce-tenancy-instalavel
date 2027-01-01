// As guardas do git das sessões (UC20) do lado do app: abrir em worktree,
// mesclar, abrir PR e o Trabalho fora da main. As decisões são do pacote
// sessoes; aqui se roda o git pela mão e se escrevem os recados do Mac.
import { alterarDentro } from "@novasce/pastas";
import { decidirMescla, destinoDoPR, sessaoJaAberta, trabalhoForaDaMain, duracao, type BranchDeSessao } from "@novasce/sessoes";
import { nomeDaPasta, seguirNoShell, viva, type Bancada, type PedidoDeSessao, type Programa, type SessaoDaBancada, type Worktree } from "./bancada";
import { NOME_DA_IA } from "./modelo";
import { branchesDeSessao, caminhoDoWorktree, commitDaBranch, enviosDe, principalDe, remotoDe, repositorioDe, retratoDaMescla, temGit } from "./repos";

export const NOME_DO_PROGRAMA: Record<string, string> = NOME_DA_IA;

/** A pergunta do worktree, quando já há sessão viva no mesmo repositório (CP-GIT-01, 02). */
export async function perguntaDeWorktree(bancada: Bancada, pasta: string): Promise<{ texto: string; repo: string } | null> {
  const mao = bancada.mao;
  const comGit = await temGit(mao, pasta);
  const home = mao.arquivos.home();
  const aberta = sessaoJaAberta({
    pasta,
    temGit: comGit,
    abertas: bancada.abertas().map((s) => ({ pasta: s.pasta, programa: s.programa === "comando" ? "comando" : s.programa, desde: String(s.criadaEm), viva: true })),
    espacos: [mao.arquivos.brain(), ...mao.arquivos.espacos()],
    home,
  });
  if (!aberta) return null;
  const ha = duracao((bancada.agora() - Number(aberta.desde)) / 1000);
  return { texto: `${nomeDaPasta(pasta, home)} tem um ${aberta.programa} aberto há ${ha}. Abrir a nova em worktree?`, repo: pasta.replace(/\/+$/, "") };
}

function diaLocal(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

/** Cria o worktree `<repo>/.worktrees/sessao-<N>-<dia>` a partir da principal, com `.worktrees/` no exclude. */
export async function criarWorktree(bancada: Bancada, pasta: string): Promise<Worktree | { erro: string }> {
  const mao = bancada.mao;
  // A pasta pode ser uma subpasta, um submódulo ou um worktree da pessoa: a raiz e o exclude quem diz é o git.
  const raiz = await mao.git(pasta, ["rev-parse", "--show-toplevel"]);
  const repo = raiz.codigo === 0 && raiz.saida.trim() ? raiz.saida.trim() : pasta;
  const arquivos = mao.arquivos.arquivos();
  const principal = await principalDe(mao, repo);
  if (!principal) return { erro: "O repositório não tem main nem master: não há de onde tirar um worktree." };
  let n = Math.max(1, bancada.sessoes().filter((s) => s.pasta.startsWith(repo)).length);
  let w = caminhoDoWorktree(repo, n, diaLocal(bancada.agora()));
  // A branch é do repositório inteiro: pode existir sem a pasta, ou ser de outro worktree.
  const tomado = async () => (await arquivos.existe(w.caminho)) || (await mao.git(repo, ["rev-parse", "--verify", "--quiet", `refs/heads/${w.branch}`])).codigo === 0;
  while (await tomado()) w = caminhoDoWorktree(repo, ++n, diaLocal(bancada.agora()));
  const s = await mao.git(repo, ["worktree", "add", "-b", w.branch, w.caminho, principal]);
  if (s.codigo !== 0) return { erro: `O git não criou o worktree: ${s.erro.trim().split("\n")[0]}` };
  const onde = (await mao.git(repo, ["rev-parse", "--git-path", "info/exclude"])).saida.trim() || ".git/info/exclude";
  const exclude = /^(\/|[A-Za-z]:)/.test(onde) ? onde : `${repo}/${onde}`;
  try {
    await alterarDentro(arquivos, exclude.replace(/\/info\/exclude$/, ""), exclude, (texto) => {
      const atual = texto ?? "";
      return atual.split("\n").includes(".worktrees/") ? null : `${atual}${atual && !atual.endsWith("\n") ? "\n" : ""}.worktrees/\n`;
    });
  } catch {
    // O worktree já existe e serve: sem o exclude, a pasta só aparece como não rastreada.
    bancada.recado("O worktree abriu, mas a pasta .worktrees vai aparecer no git status: não consegui gravar o exclude.", true);
  }
  return { repo, caminho: w.caminho, branch: w.branch };
}

/**
 * A sessão num worktree novo. Sem worktree, nada abre e volta o porquê: a pessoa
 * pediu para separar, e só ela escolhe pôr dois agentes nos mesmos arquivos.
 */
export async function abrirEmWorktree(bancada: Bancada, { repo, ...p }: Omit<PedidoDeSessao, "pasta" | "worktree"> & { repo: string }): Promise<SessaoDaBancada | { erro: string }> {
  const w = await criarWorktree(bancada, repo);
  if ("erro" in w) return w;
  const base = p.nome?.trim() || nomeDaPasta(repo, bancada.mao.arquivos.home());
  try {
    return await bancada.abrir({ ...p, pasta: w.caminho, nome: `${base}, ${w.branch}`, worktree: w });
  } catch (e) {
    await bancada.desfazerWorktree(w).catch(() => {});
    throw e;
  }
}

/** Mesclar a branch na principal, na pasta principal do repo (CP-GIT-06). Devolve se mesclou. */
export async function mesclar(bancada: Bancada, repo: string, branch: string): Promise<boolean> {
  const mao = bancada.mao;
  const curto = nomeDaPasta(repo, mao.arquivos.home());
  const d = decidirMescla({ ...(await retratoDaMescla(mao, repo)), branch });
  if (d.tipo === "recusa") {
    const texto =
      d.motivo === "outra-branch"
        ? `Não mesclou: a pasta principal de ${curto} está em ${d.branch}. A branch ${branch} ficou.`
        : d.motivo === "pasta-principal-ocupada"
          ? `Não mesclou: a pasta principal de ${curto} tem arquivo mudado ou um merge no meio. A branch ${branch} ficou.`
          : `Não mesclou: ${curto} não tem main nem master. A branch ${branch} ficou.`;
    bancada.recado(texto, true);
    return false;
  }
  const s = await mao.git(repo, d.git);
  if (s.codigo !== 0) {
    // Conflito: o merge é desfeito na hora, para a pasta principal ficar como estava.
    if ((await mao.git(repo, ["rev-parse", "--verify", "--quiet", "MERGE_HEAD"])).codigo === 0) await mao.git(repo, ["merge", "--abort"]);
    bancada.recado(`Não mesclou: o git recusou (conflito). Nada mudou na main; a branch ${branch} ficou.`, true);
    return false;
  }
  const sha = (await mao.git(repo, ["rev-parse", "--short", "HEAD"])).saida.trim();
  const principal = (await principalDe(mao, repo)) ?? "main";
  bancada.recado(`${branch} mesclada na ${principal} de ${curto}${sha ? ` (${sha})` : ""}. Falta mandar para o GitHub.`, false);
  return true;
}

/** Abrir PR: manda a branch e abre a página de comparação; o PR é a pessoa quem cria (CP-GIT-07). */
export async function abrirPR(bancada: Bancada, repo: string, branch: string): Promise<boolean> {
  const mao = bancada.mao;
  const principal = (await principalDe(mao, repo)) ?? "main";
  const remoto = await remotoDe(mao, repo);
  const destino = remoto ? destinoDoPR(remoto, await enviosDe(mao, repo), principal, branch) : null;
  if (destino && "recusa" in destino && destino.recusa === "envia-para-outro-lugar") {
    const curto = nomeDaPasta(repo, mao.arquivos.home());
    bancada.recado(`Não mandei ${branch}: o origin de ${curto} envia para um endereço diferente do que lê. A branch ficou. O git remote -v mostra os dois.`, true);
    return false;
  }
  const endereco = destino && "endereco" in destino ? destino.endereco : null;
  const push = endereco ? await mao.git(repo, ["push", "-u", "origin", branch]) : null;
  if (!endereco || !push || push.codigo !== 0) {
    bancada.recado(`O push de ${branch} não passou (remoto fora do GitHub ou sem acesso). A branch ficou.`, true);
    return false;
  }
  await mao.abrirNoNavegador(endereco);
  bancada.recado(`${branch} foi para o GitHub; a página do PR abriu no navegador. O PR é você quem cria.`, false);
  return true;
}

export interface ForaDaMain extends BranchDeSessao {
  repo: string;
  principal: string;
}

/**
 * Uma sessão com os commits da branch. O git aceita aspas, `$` e `;` em nome de
 * branch, e o comando passa por um shell: vão os identificadores dos commits,
 * nunca os nomes.
 */
export async function verCommits(bancada: Bancada, b: ForaDaMain): Promise<SessaoDaBancada | null> {
  const [de, ate] = await Promise.all([commitDaBranch(bancada.mao, b.repo, b.principal), commitDaBranch(bancada.mao, b.repo, b.nome)]);
  if (!de || !ate) {
    bancada.recado(`Não achei os commits de ${b.nome}: a branch mudou ou saiu.`, true);
    return null;
  }
  return bancada.abrir({
    programa: "comando",
    pasta: b.repo,
    nome: `${b.nome} em ${b.repo.split("/").pop()}`,
    comando: `git --no-pager log --oneline --stat ${de}..${ate}; ${seguirNoShell(bancada.mao.sistema)}`,
  });
}

/** Os repos que já tiveram worktree do app e os das sessões abertas; as branches de sessão com commit e sem aba. */
export async function listarForaDaMain(bancada: Bancada, tambem: string[] = []): Promise<ForaDaMain[]> {
  const mao = bancada.mao;
  const repos = new Set<string>();
  for (const s of bancada.sessoes()) if (s.worktree) repos.add(s.worktree.repo);
  for (const s of bancada.abertas()) if (!s.worktree && (await temGit(mao, s.pasta))) repos.add(s.pasta.replace(/\/+$/, ""));
  // As outras pastas entram pela principal do repositório, e só se ele ainda não está na lista.
  const donos = new Set<string>();
  if (tambem.length) for (const r of repos) donos.add(await repositorioDe(mao, r));
  for (const p of tambem) {
    if (!(await temGit(mao, p))) continue;
    const dono = await repositorioDe(mao, p);
    if (donos.has(dono)) continue;
    donos.add(dono);
    repos.add(dono.endsWith("/.git") ? dono.slice(0, -5) : p);
  }
  // O nome da branch se repete entre repositórios (`sessao-1-<dia>`): a aberta só esconde a do dela.
  const abertas = new Map<string, string[]>();
  for (const { worktree: w } of bancada.abertas()) {
    if (!w) continue;
    const dono = await repositorioDe(mao, w.repo);
    abertas.set(dono, [...(abertas.get(dono) ?? []), w.branch]);
  }
  const lista: ForaDaMain[] = [];
  for (const repo of repos) {
    const r = trabalhoForaDaMain(await branchesDeSessao(mao, repo), abertas.get(await repositorioDe(mao, repo)) ?? []);
    const principal = (await principalDe(mao, repo)) ?? "main";
    lista.push(...r.lista.map((b) => ({ ...b, repo, principal })));
  }
  return lista.sort((a, b) => (b.data ?? 0) - (a.data ?? 0));
}

/** "fechada há 4 min", como o Retomar.quando do Mac. */
export function quandoFechou(ms: number): string {
  const s = ms / 1000;
  if (s < 90) return "fechada agora há pouco";
  if (s < 3600) return `fechada há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `fechada há ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return `fechada há ${d} ${d === 1 ? "dia" : "dias"}`;
}

/**
 * A última conversa da pasta pode ser de outra sessão: a mesma IA, na mesma pasta,
 * aberta ao mesmo tempo que esta ou depois. Outra conta do Claude também conta: as
 * conversas são as mesmas (ver `conta.rs`). A que fechou antes de esta nascer, não.
 */
export function divideAConversa(bancada: Bancada, s: SessaoDaBancada): boolean {
  const pasta = (x: SessaoDaBancada) => x.pasta.replace(/\/+$/, "");
  return bancada
    .sessoes()
    .some((x) => x.id !== s.id && x.programa === s.programa && pasta(x) === pasta(s) && (viva(x) || x.ultimaVez >= s.criadaEm));
}

/**
 * O comando de retomar que o --help da CLI aceita; null quando ela não tem. Com
 * mais de uma conversa possível, a lista da CLI: "a última" poria duas sessões na mesma.
 */
export async function opcoesDeRetomar(bancada: Bancada, s: SessaoDaBancada): Promise<string[] | null> {
  const { programa } = s;
  if (programa !== "claude" && programa !== "codex") return null;
  const escolher = divideAConversa(bancada, s);
  const r = await bancada.mao.cli.ajuda(programa);
  if (!("codigo" in r) || r.codigo !== 0) return null;
  if (programa === "codex" && /\bresume\b/.test(r.saida)) return escolher ? ["resume"] : ["resume", "--last"];
  if (escolher) return /--resume\b/.test(r.saida) ? ["--resume"] : null;
  return r.saida.includes("--continue") ? ["--continue"] : null;
}
