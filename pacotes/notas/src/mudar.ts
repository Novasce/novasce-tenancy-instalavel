// Renomear e mover no disco, com os links acertados. O plano sai do núcleo comum (`@novasce/vault`)
// sobre uma foto das notas; no disco, cada passo confere se ainda é o que a foto viu.
import type { Arquivos } from "@novasce/pastas";
import { mesmaForma, mover, renomear, type Arquivos as ArquivosDoVault, type MudancaNoVault, type TextoMudado } from "@novasce/vault";
import { fraseDoErro, type Sistema } from "./erros";
import type { ListaDeNotas, MaoDasNotas } from "./mao";
import { juntar, mesmoLugar, nomeDaNota, nomeQueVale, pastaDaNota, pastaQueVale } from "./nomes";
import { naoEhUtf8 } from "./texto";

export interface RaizDasNotas {
  raiz: string;
  pular: string[];
}

export interface Mudou {
  mudanca: MudancaNoVault;
  /** Notas que citam esta e tiveram o link acertado. */
  acertadas: number;
  /** As que ficaram como estavam: mudaram no meio, ou não são UTF-8. */
  ficaram: string[];
}

/** Os textos das notas de uma ou mais raízes, parados no tempo. O núcleo planeja sobre ela; nada aqui grava. */
class Foto implements ArquivosDoVault {
  private filhos = new Map<string, string[]>();
  private pastas = new Set<string>();
  private lugares = new Set<string>();
  readonly textos = new Map<string, string>();

  constructor(private sistema: Sistema) {}

  async tirar(mao: MaoDasNotas, { raiz, pular }: RaizDasNotas): Promise<ListaDeNotas> {
    const lista = await mao.listar(raiz, pular);
    if (lista.cortou) throw new Error("são notas demais para acertar os links");
    this.pastas.add(raiz);
    const por = (rel: string) => {
      const pai = pastaDaNota(rel);
      const inteiro = `${raiz}/${rel}`;
      const nomes = this.filhos.get(pai === "" ? raiz : `${raiz}/${pai}`);
      const nome = rel.slice(rel.lastIndexOf("/") + 1);
      if (nomes) nomes.push(nome);
      else this.filhos.set(pai === "" ? raiz : `${raiz}/${pai}`, [nome]);
      this.lugares.add(mesmoLugar(inteiro, this.sistema));
      return inteiro;
    };
    for (const p of lista.pastas) this.pastas.add(por(p));
    for (const n of lista.notas) por(n.caminho);
    for (let i = 0; i < lista.notas.length; ) {
      const lote = lista.notas.slice(i, i + 1000);
      const { textos } = await mao.ler(raiz, lote.map((n) => n.caminho));
      if (textos.length === 0) throw new Error("a leitura das notas parou no meio");
      textos.forEach((t, k) => {
        if (t !== null) this.textos.set(`${raiz}/${lote[k].caminho}`, t);
      });
      i += textos.length;
    }
    return lista;
  }

  ler(caminho: string): string | null {
    return this.textos.get(caminho) ?? null;
  }
  existe(caminho: string): boolean {
    return this.lugares.has(mesmoLugar(caminho, this.sistema));
  }
  ehPasta(caminho: string): boolean {
    return this.pastas.has(caminho);
  }
  listar(pasta: string): string[] {
    return this.filhos.get(pasta) ?? [];
  }
  real(caminho: string): string {
    return caminho;
  }
  gravar(): void {}
  mover(): void {}
}

export interface Lugares {
  arquivos: Arquivos;
  mao: MaoDasNotas;
  sistema: Sistema;
}

/** Leva a nota e acerta os links. `vizinhos`: as raízes que também podem citar esta (o Pessoal cita os espaços). */
export async function mudarANota(
  l: Lugares,
  onde: RaizDasNotas,
  caminho: string,
  para: { nome: string } | { pasta: string },
  vizinhos: RaizDasNotas[] = [],
): Promise<Mudou> {
  let nome = "";
  let pasta = "";
  if ("nome" in para) {
    const v = nomeQueVale(para.nome, l.sistema);
    if ("recusa" in v) throw new Error(v.recusa);
    if (v.nome === nomeDaNota(caminho).normalize("NFC")) throw new Error("O nome é o mesmo.");
    nome = v.nome;
  } else {
    const v = pastaQueVale(para.pasta, l.sistema);
    if ("recusa" in v) throw new Error(v.recusa);
    pasta = v.pasta;
  }
  const foto = new Foto(l.sistema);
  const lista = await foto.tirar(l.mao, onde);
  for (const v of vizinhos) if (v.raiz !== onde.raiz) await foto.tirar(l.mao, v);
  // A pasta que já existe entra com o nome dela no disco, na forma em que o acento está lá.
  if (!("nome" in para)) pasta = lista.pastas.find((p) => mesmoLugar(p, l.sistema) === mesmoLugar(pasta, l.sistema)) ?? pasta;
  const mudanca =
    "nome" in para
      ? renomear(foto, onde.raiz, caminho, nome, vizinhos.map((v) => v.raiz))
      : moverPara(foto, onde.raiz, caminho, pasta, vizinhos.map((v) => v.raiz));
  const tortas = mudanca.textos.filter((t) => naoEhUtf8(t.antes));
  mudanca.textos = mudanca.textos.filter((t) => !tortas.includes(t));
  const { feitos, ficaram } = await aplicar(l, mudanca);
  mudanca.textos = feitos;
  const propria = (t: TextoMudado) => t.raiz === mudanca.raiz && t.caminho === mudanca.para;
  return { mudanca, acertadas: feitos.filter((t) => !propria(t)).length, ficaram: [...tortas.map((t) => t.caminho), ...ficaram] };
}

/** O núcleo limpa o nome de cada pasta; a que já existe com outra forma de acento fica como está no disco. */
function moverPara(foto: Foto, raiz: string, caminho: string, pasta: string, vizinhos: string[]): MudancaNoVault {
  if (mesmaForma(pasta) === mesmaForma(pastaDaNota(caminho))) throw new Error("Já está nessa pasta.");
  return mover(foto, raiz, caminho, pasta, vizinhos);
}

const inteiro = (t: TextoMudado): string => `${t.raiz}/${t.caminho}`;

/** Move e depois troca os textos, um por um. O disco recusou no meio: tudo volta, e o erro diz o que não voltou. */
async function aplicar(l: Lugares, m: MudancaNoVault): Promise<{ feitos: TextoMudado[]; ficaram: string[] }> {
  await l.arquivos.moverDentro(m.raiz, juntar(m.raiz, m.de), juntar(m.raiz, m.para));
  const feitos: TextoMudado[] = [];
  const ficaram: string[] = [];
  try {
    for (const t of m.textos) {
      if (await l.arquivos.trocarDentro(t.raiz, inteiro(t), t.antes, t.depois)) feitos.push(t);
      else ficaram.push(t.caminho);
    }
  } catch (e) {
    const naoVoltou: string[] = [];
    for (const t of feitos) {
      const voltou = await Promise.resolve(l.arquivos.trocarDentro(t.raiz, inteiro(t), t.depois, t.antes)).catch(() => false);
      if (!voltou) naoVoltou.push(nomeDaNota(t.caminho));
    }
    await Promise.resolve(l.arquivos.moverDentro(m.raiz, juntar(m.raiz, m.para), juntar(m.raiz, m.de))).catch(() => naoVoltou.unshift(`a própria nota, que está em ${m.para}`));
    const resto = naoVoltou.length ? ` Não voltaram: ${naoVoltou.join(", ")}.` : " Nada mudou.";
    throw new Error(`não acertei os links: ${fraseDoErro(e, l.sistema)}.${resto}`);
  }
  return { feitos, ficaram };
}

/** Desfaz só o que ainda está como o app deixou. Devolve as notas que ficaram, porque mudaram depois. */
export async function desfazerMudanca(l: Lugares, m: MudancaNoVault): Promise<string[]> {
  await l.arquivos.moverDentro(m.raiz, juntar(m.raiz, m.para), juntar(m.raiz, m.de));
  const ficaram: string[] = [];
  for (const t of m.textos) {
    const aqui = t.raiz === m.raiz && t.caminho === m.para ? { ...t, caminho: m.de } : t;
    const voltou = await Promise.resolve(l.arquivos.trocarDentro(aqui.raiz, inteiro(aqui), t.depois, t.antes)).catch(() => false);
    if (!voltou) ficaram.push(aqui.caminho);
  }
  return ficaram;
}
