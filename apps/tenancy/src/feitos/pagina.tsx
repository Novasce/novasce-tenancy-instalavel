// O que a IA fez, na cara nova: o registro, o que falta juntar e as horas numa página só. As
// três abas são três páginas do app, e o menu leva a cada uma. O alto não anda ao trocar.
import { useCallback, useState } from "react";
import type { LeituraDoRelatorio } from "@novasce/relatorio";
import { fraseDoQueVolta } from "@novasce/registro";
import { dataPorExtenso } from "../agora/partes";
import { nomeDaPasta, type Bancada } from "../bancada/bancada";
import type { ContaDoClaude } from "../bancada/contas";
import { abrirPR, mesclar, verCommits, type ForaDaMain } from "../bancada/guardas";
import type { Motor } from "@novasce/pastas";
import { NOME_DA_IA } from "../bancada/modelo";
import { Frequencia } from "../cara/Frequencia";
import { EstadoDaTela } from "../casca/estado";
import type { Pagina } from "../casca/Lateral";
import { useLeitura, useUmaPorVez } from "../pastas/comum";
import { PaginaDoRelatorio } from "../relatorio/pagina";
import { duracao } from "@novasce/sessoes";
import "./feitos.css";
import { fraseDoResultado, mexer, soOQueMudou } from "./desfazer";
import { DIAS_DO_REGISTRO, lerRegistro, type FeitoAqui, type Registro } from "./ler";

export type AbaDosFeitos = Extract<Pagina, "o-que-a-ia-fez" | "fora-da-main" | "relatorio">;
export const ABAS_DOS_FEITOS: { id: AbaDosFeitos; rotulo: string }[] = [
  { id: "o-que-a-ia-fez", rotulo: "Registro" },
  { id: "fora-da-main", rotulo: "Por juntar" },
  { id: "relatorio", rotulo: "Horas e contas" },
];
const FEITOS_POR_VEZ = 40;
const DIA_MS = 86_400_000;

const NUMEROS = ["nenhuma", "uma", "duas", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez"];
const maiuscula = (t: string) => t.slice(0, 1).toUpperCase() + t.slice(1);
const emPalavras = (n: number) => maiuscula(NUMEROS[n] ?? String(n));
const diaDe = (ms: number) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
const horaDe = (ms: number) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(ms);

type Frase = [antes: string, destaque: string, depois: string, segunda: string];

export function fraseDoRegistro(r: Registro | null, falhou: boolean, agora: number): Frase {
  if (!r) return falhou ? ["Não deu para ", "ler", " o registro.", ""] : ["", "Lendo", " o que a IA fez.", ""];
  const hoje = r.feitos.filter((f) => diaDe(f.em) === diaDe(agora)).length;
  const voltam = r.feitos.filter((f) => f.volta.acao === "desfazer").length;
  const segunda = voltam ? `${emPalavras(voltam)} ${voltam === 1 ? "volta" : "voltam"} com um clique.` : r.feitos.length ? "Nenhuma volta por aqui agora." : `Nem nos últimos ${NUMEROS[DIAS_DO_REGISTRO]} dias.`;
  return hoje ? ["", emPalavras(hoje), hoje === 1 ? " coisa feita hoje." : " coisas feitas hoje.", segunda] : ["", "Nada", " feito hoje.", segunda];
}

function fraseDeJuntar(n: number): Frase {
  return n ? ["", n === 1 ? "Um" : n === 2 ? "Dois" : emPalavras(n), n === 1 ? " trabalho por juntar." : " trabalhos por juntar.", "Está pronto numa branch, e a principal ainda não tem."] : ["", "Nada", " por juntar.", "O que as sessões fizeram já está na principal."];
}

export function OQueAIaFez(p: {
  aba: AbaDosFeitos;
  ir: (p: Pagina) => void;
  bancada: Bancada;
  foraDaMain: ForaDaMain[];
  atualizarForaDaMain: () => Promise<void>;
  relatorio: LeituraDoRelatorio;
  contas: ContaDoClaude[];
  irParaSessao: (id: string) => void;
  semRelogio?: boolean;
}) {
  const ler = useCallback(() => lerRegistro(p.bancada), [p.bancada]);
  const [leitura, reler] = useLeitura(ler, p.semRelogio);
  const registro = leitura.fase === "pronta" ? leitura.valor : null;
  const agora = p.bancada.agora();
  const [antes, destaque, depois, segunda] =
    p.aba === "o-que-a-ia-fez"
      ? fraseDoRegistro(registro, leitura.fase === "erro", agora)
      : p.aba === "fora-da-main"
        ? fraseDeJuntar(p.foraDaMain.length)
        : (["As ", "horas", " da IA.", "Quanto ela trabalhou, em que pastas, e o limite de cada conta."] satisfies Frase);
  return (
    <div className="cara cn-pg" data-pagina={p.aba} data-rolagem="feitos">
      <div className="cn-miolo">
        <header className="cn-pg-topo" data-regiao="feitos-topo">
          <h1>
            <span className="uma-linha">
              {antes}
              <em>{destaque}</em>
              {depois}
            </span>
            <span className="uma-linha cn-segunda">{segunda}</span>
          </h1>
        </header>
        <div className="cn-pg-abas" role="tablist" aria-label="O que a IA fez" data-regiao="feitos-abas">
          {ABAS_DOS_FEITOS.map((a) => (
            <button key={a.id} type="button" role="tab" data-aba={a.id} aria-selected={p.aba === a.id} aria-label={`Aba ${a.rotulo}`} className={p.aba === a.id ? "chip ativo" : "chip"} onClick={() => p.ir(a.id)}>
              {a.rotulo}
              {a.id === "fora-da-main" ? <span className="cn-pg-numero">{p.foraDaMain.length || ""}</span> : null}
            </button>
          ))}
        </div>
        <div className="cn-pg-fio">
          <Frequencia acordados={[p.aba === "o-que-a-ia-fez" && leitura.fase === "carregando"]} altura={18} />
        </div>
        {p.aba === "o-que-a-ia-fez" ? (
          <AbaDoRegistro bancada={p.bancada} registro={registro} erro={leitura.fase === "erro" ? leitura.motivo : null} falhou={leitura.fase === "pronta" ? leitura.falhou : null} reler={reler} agora={agora} />
        ) : p.aba === "fora-da-main" ? (
          <AbaDeJuntar bancada={p.bancada} lista={p.foraDaMain} atualizar={p.atualizarForaDaMain} irParaSessao={p.irParaSessao} />
        ) : (
          <PaginaDoRelatorio leitura={p.relatorio} contas={p.contas} agora={() => p.bancada.agora()} semRelogio={p.semRelogio} dentro />
        )}
      </div>
    </div>
  );
}

type Filtro = "tudo" | Motor | "volta";
const FILTROS: { id: Filtro; rotulo: string }[] = [
  { id: "tudo", rotulo: "Tudo" },
  { id: "claude", rotulo: NOME_DA_IA.claude },
  { id: "codex", rotulo: NOME_DA_IA.codex },
  { id: "agy", rotulo: NOME_DA_IA.agy },
  { id: "volta", rotulo: "Dá para desfazer" },
];
const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function AbaDoRegistro(p: { bancada: Bancada; registro: Registro | null; erro: string | null; falhou: string | null; reler: () => void; agora: number }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("tudo");
  const [quantos, setQuantos] = useState(FEITOS_POR_VEZ);
  const [ocupado, umaPorVez] = useUmaPorVez(p.bancada);
  const home = p.bancada.mao.arquivos.home();
  const onde = (f: FeitoAqui) => nomeDaPasta(f.repo, home);
  const procura = semAcento(busca.trim());
  const lista = (p.registro?.feitos ?? []).filter(
    (f) => (filtro === "tudo" || (filtro === "volta" ? f.volta.acao === "desfazer" : f.ia === filtro)) && (!procura || semAcento([f.titulo, onde(f), ...f.pecas.flatMap((x) => x.arquivos.map((a) => a.caminho))].join(" ")).includes(procura)),
  );
  const dias: { dia: string; feitos: FeitoAqui[] }[] = [];
  for (const f of lista.slice(0, quantos)) {
    const dia = diaDe(f.em);
    if (dias.at(-1)?.dia !== dia) dias.push({ dia, feitos: [] });
    dias.at(-1)!.feitos.push(f);
  }
  const nomeDoDia = (d: { dia: string; feitos: FeitoAqui[] }) => (d.dia === diaDe(p.agora) ? "Hoje" : d.dia === diaDe(p.agora - DIA_MS) ? "Ontem" : dataPorExtenso(d.feitos[0].em));

  const fazer = (f: FeitoAqui, acao: "desfazer" | "refazer") =>
    umaPorVez(async () => {
      const v = await mexer(p.bancada.mao, f, acao);
      const volta = acao === "desfazer" ? "refazer" : "desfazer";
      p.bancada.recado(
        fraseDoResultado(v, acao),
        !v.mexeu.length,
        v.mexeu.length
          ? async () => {
              const r = await mexer(p.bancada.mao, soOQueMudou(f, v, acao), volta);
              p.reler();
              return fraseDoResultado(r, volta);
            }
          : undefined,
      );
      p.reler();
    });

  const nota = p.falhou ? `Não consegui ler de novo: ${p.falhou}. A lista é a de antes.` : p.registro?.falhas.length ? `O git não respondeu em ${p.registro.falhas.map((x) => nomeDaPasta(x, home)).join(", ")}.` : p.registro?.cortou ? "Há pasta com mais de 200 feitos na semana: aparecem os mais novos." : "";
  return (
    <>
      <div className="cn-pg-barra" data-regiao="feitos-barra">
        <input type="search" className="campo" aria-label="Procurar no que foi feito" placeholder="Procurar no que foi feito" value={busca} onChange={(e) => (setBusca(e.target.value), setQuantos(FEITOS_POR_VEZ))} />
        <div className="cn-pg-filtros" role="group" aria-label="Mostrar">
          {FILTROS.map((f) => (
            <button key={f.id} type="button" className={filtro === f.id ? "chip ativo" : "chip"} aria-pressed={filtro === f.id} onClick={() => (setFiltro(f.id), setQuantos(FEITOS_POR_VEZ))}>
              {f.rotulo}
            </button>
          ))}
        </div>
      </div>
      <p className="cn-pg-nota uma-linha" data-regiao="feitos-nota" role="status" title={nota}>
        {nota}
      </p>
      <div className="cn-pg-corpo" data-regiao="feitos-corpo">
        {p.erro !== null ? (
          <EstadoDaTela estado="erro" titulo="Não deu para ler o que a IA fez" texto={p.erro} acao={{ rotulo: "Tentar de novo", fazer: p.reler }} />
        ) : !p.registro ? (
          <EstadoDaTela estado="carregando" titulo="Lendo o que a IA fez" texto="Dos últimos sete dias, nas pastas das suas sessões e das suas notas." />
        ) : !lista.length ? (
          <EstadoDaTela estado="vazio" titulo={p.registro.feitos.length ? "Nada com isso nos últimos sete dias" : "Nada nos últimos sete dias"} texto={p.registro.feitos.length ? "Troque o filtro ou a busca." : "Quando a IA fechar um trabalho com commit, ele aparece aqui com o nome dela."} />
        ) : (
          dias.map((d) => (
            <section key={d.dia} aria-label={nomeDoDia(d)}>
              <h2 className="cn-pg-dia">{nomeDoDia(d)}</h2>
              <ul>
                {d.feitos.map((f) => {
                  const apoio = f.pasta ? fraseDoQueVolta(f.volta) : "Está numa branch que falta juntar.";
                  const nomes = f.pecas.map((x) => x.arquivos.at(-1)!.caminho);
                  const { acao } = f.volta;
                  return (
                    <li key={f.id} className="cn-pg-linha cn-ft-linha" data-feito={f.titulo} data-acao={acao ?? undefined}>
                      <span className="cn-pg-fraco">{horaDe(f.em)}</span>
                      <span className="cn-pg-textos">
                        <strong className="uma-linha" title={f.titulo}>
                          {f.titulo}
                        </strong>
                        <span className="cn-pg-apoio uma-linha" title={[apoio, ...nomes.slice(0, 12), ...(nomes.length > 12 ? [`e mais ${nomes.length - 12}`] : [])].join("\n")}>
                          {apoio}
                        </span>
                      </span>
                      <span className="cn-pg-textos">
                        <span className="cn-pg-fraco uma-linha" title={f.pasta ?? f.repo}>
                          {onde(f)}
                        </span>
                        <span className="cn-pg-fraco uma-linha">{NOME_DA_IA[f.ia]}</span>
                      </span>
                      {acao ? (
                        <button type="button" className="secundario" disabled={ocupado} aria-label={`${acao === "desfazer" ? "Desfazer" : "Refazer"}: ${f.titulo}`} title={apoio} onClick={() => void fazer(f, acao)}>
                          {acao === "desfazer" ? "Desfazer" : "Refazer"}
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
        {lista.length > quantos ? (
          <button type="button" className="secundario cn-pg-mais" onClick={() => setQuantos(quantos + FEITOS_POR_VEZ)}>
            Ver mais {Math.min(FEITOS_POR_VEZ, lista.length - quantos)}
          </button>
        ) : null}
      </div>
      <p className="cn-pg-pe">
        Aqui entra o que a IA fechou com commit e assinou; o que ela mudou sem commit não aparece. Desfazer troca os arquivos da pasta, e o commit continua na história. Fica só neste computador, e ninguém do time vê. O que foi para o Tenancy se corrige lá.
      </p>
    </>
  );
}

function AbaDeJuntar(p: { bancada: Bancada; lista: ForaDaMain[]; atualizar: () => Promise<void>; irParaSessao: (id: string) => void }) {
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [ocupado, umaPorVez] = useUmaPorVez(p.bancada);
  const home = p.bancada.mao.arquivos.home();
  const chave = (b: ForaDaMain) => `${b.repo}|${b.nome}`;
  return (
    <>
      <div className="cn-pg-corpo" data-regiao="juntar-corpo">
        {p.lista.length ? (
          <ul className="cn-pg-lista">
            {p.lista.map((b) => {
              const onde = nomeDaPasta(b.repo, home);
              const certo = confirmar === chave(b);
              return (
                <li key={chave(b)} className="cn-pg-linha cn-jt-linha" data-branch={b.nome}>
                  <span className="cn-pg-textos">
                    <strong className="uma-linha" title={b.assunto || b.nome}>
                      {b.assunto || b.nome}
                    </strong>
                    <span className="cn-pg-apoio uma-linha" title={`${b.nome}, em ${onde}`}>
                      {certo ? `Juntar na ${b.principal} de ${onde}, sem revisão?` : `${b.commitsForaDaMain === 1 ? "1 commit" : `${b.commitsForaDaMain} commits`} em ${onde}, o último há ${duracao(p.bancada.agora() / 1000 - (b.data ?? 0))}`}
                    </span>
                  </span>
                  <span className="cn-jt-botoes">
                    <button
                      type="button"
                      className="secundario"
                      disabled={ocupado}
                      aria-label={certo ? "Cancelar" : `Ver o que mudou em ${b.nome}`}
                      onClick={() =>
                        certo
                          ? setConfirmar(null)
                          : void umaPorVez(async () => {
                              const s = await verCommits(p.bancada, b);
                              if (s) p.irParaSessao(s.id);
                            })
                      }
                    >
                      {certo ? "Cancelar" : "Ver o que mudou"}
                    </button>
                    <button
                      type="button"
                      className="secundario"
                      disabled={ocupado}
                      aria-label={certo ? `Confirmar e juntar ${b.nome}` : `Juntar ${b.nome} sem revisão`}
                      title="Junta na pasta principal, só quando ela está limpa. Não manda para o GitHub. Pede um segundo clique."
                      onClick={() =>
                        certo
                          ? void umaPorVez(async () => {
                              setConfirmar(null);
                              await mesclar(p.bancada, b.repo, b.nome);
                              await p.atualizar();
                            })
                          : setConfirmar(chave(b))
                      }
                    >
                      {certo ? "Confirmar e juntar" : "Juntar sem revisão"}
                    </button>
                    <button
                      type="button"
                      className="primario"
                      disabled={ocupado || certo}
                      aria-label={`Pedir a revisão de ${b.nome}`}
                      title="Manda a branch para o GitHub e abre a página do PR. O PR é você quem cria, lá."
                      onClick={() =>
                        void umaPorVez(async () => {
                          await abrirPR(p.bancada, b.repo, b.nome);
                          await p.atualizar();
                        })
                      }
                    >
                      Pedir a revisão
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <EstadoDaTela estado="vazio" titulo="Nada por juntar" texto="Quando uma sessão em worktree fecha com commit e a branch fica, ela aparece aqui." />
        )}
      </div>
      <p className="cn-pg-pe">Serve a quem trabalha com código: cada sessão separada faz a sua branch, e aqui ela entra na principal. Nada aqui some sozinho.</p>
    </>
  );
}
