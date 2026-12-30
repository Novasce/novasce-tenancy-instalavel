// O CADERNO: a nota aberta e as que ainda não foram ao disco. Quem grava é ele, e só ele:
// - uma operação por vez, na ordem;
// - cada gravação confere se o arquivo ainda é o que foi lido, e troca de uma vez;
// - o que a pessoa digitou nunca se perde calado: se o disco recusou, ou se a nota mudou por
//   fora, o texto fica preso aqui até gravar ou até ela escolher.
import type { Arquivos } from "@novasce/pastas";
import type { MudancaNoVault } from "@novasce/vault";
import { fraseDoErro } from "./erros";
import { desfazerMudanca, mudarANota, type Lugares, type Mudou, type RaizDasNotas } from "./mudar";
import { juntar, mesmoLugar, nomeDaNota, pastaDaNota } from "./nomes";
import { naoEhUtf8, paraODisco, paraOEditor } from "./texto";

export type Situacao = "nova" | "gravada" | "por-gravar" | "erro" | "conflito" | "sumiu" | "so-leitura";

export interface Folha {
  /** A mesma enquanto a nota está aberta, também depois de mudar de nome. */
  readonly id: number;
  readonly raiz: string;
  readonly caminho: string;
  /** Como está no editor. */
  readonly texto: string;
  readonly situacao: Situacao;
  /** Por que não gravou. */
  readonly motivo: string | null;
  /** No conflito, o texto que está no disco. */
  readonly doDisco: string | null;
  /** Mudando de nome ou de pasta: ninguém escreve até acabar. */
  readonly mudando: boolean;
}

export type Estado =
  | { fase: "nada" }
  | { fase: "abrindo"; raiz: string; caminho: string }
  | { fase: "sumiu"; raiz: string; caminho: string }
  | { fase: "falhou"; raiz: string; caminho: string; motivo: string }
  | { fase: "aberta"; folha: Folha };

/** O editor que está na tela. Trocar o texto dele é na hora, para nenhuma tecla cair no meio. */
export interface EditorLigado {
  texto(): string;
  trocar(texto: string): void;
}

/** O que dá para desfazer: a frase do que aconteceu. */
export type Desfazer = () => Promise<string>;

let proxima = 1;

class FolhaViva implements Folha {
  readonly id = proxima++;
  /** O arquivo como estava na última leitura ou gravação; null: não existe. */
  bruto: string | null;
  /** O texto do editor que corresponde a ele. */
  noDisco: string;
  motivo: string | null = null;
  outra: { bruto: string; texto: string } | null = null;
  sumiu = false;
  mudando = false;

  constructor(
    readonly raiz: string,
    public caminho: string,
    bruto: string | null,
    public texto: string,
  ) {
    this.bruto = bruto;
    this.noDisco = texto;
  }

  get inteiro(): string {
    return juntar(this.raiz, this.caminho);
  }
  get suja(): boolean {
    return this.texto !== this.noDisco;
  }
  get soLeitura(): boolean {
    return this.bruto !== null && naoEhUtf8(this.bruto);
  }
  get doDisco(): string | null {
    return this.outra?.texto ?? null;
  }
  get situacao(): Situacao {
    if (this.outra) return "conflito";
    if (this.sumiu) return "sumiu";
    if (this.soLeitura) return "so-leitura";
    if (this.suja) return this.motivo ? "erro" : "por-gravar";
    return this.bruto === null ? "nova" : "gravada";
  }
}

export class Caderno {
  private folhas = new Set<FolhaViva>();
  private estado: Estado = { fase: "nada" };
  private aberta: FolhaViva | null = null;
  private editor: EditorLigado | null = null;
  private fila: Promise<unknown> = Promise.resolve();
  private ouvintes = new Set<() => void>();
  private vez = 0;

  constructor(private l: Lugares) {}

  private get arquivos(): Arquivos {
    return this.l.arquivos;
  }

  ouvir(f: () => void): () => void {
    this.ouvintes.add(f);
    return () => void this.ouvintes.delete(f);
  }
  private avisar(): void {
    // Um objeto novo a cada aviso: quem desenha compara pela identidade.
    if (this.aberta) this.estado = { fase: "aberta", folha: this.retrato(this.aberta) };
    for (const f of [...this.ouvintes]) f();
  }
  private retrato(f: FolhaViva): Folha {
    const { id, raiz, caminho, texto, situacao, motivo, doDisco, mudando } = f;
    return { id, raiz, caminho, texto, situacao, motivo, doDisco, mudando };
  }

  ver = (): Estado => this.estado;

  /** As notas com texto que não está no disco, a aberta também. */
  porGravar(): Folha[] {
    this.recolher();
    return [...this.folhas].filter((f) => f.suja).map((f) => this.retrato(f));
  }

  private emOrdem<T>(f: () => Promise<T>): Promise<T> {
    const vez = this.fila.then(f);
    this.fila = vez.catch(() => {});
    return vez;
  }

  /** O editor passou a mostrar a nota aberta. Devolve a função que o desliga. */
  ligar(editor: EditorLigado): () => void {
    this.editor = editor;
    return () => {
      if (this.editor !== editor) return;
      void this.gravar();
      this.editor = null;
    };
  }

  /** Traz do editor a tecla que ainda não chegou. */
  private recolher(): void {
    if (this.editor && this.aberta) this.aberta.texto = this.editor.texto();
  }

  /** Chegou uma tecla que ainda não foi enviada: a nota deixa de se dizer gravada. */
  mexeu(): void {
    this.recolher();
    this.avisar();
  }

  escreveu(texto: string): void {
    if (!this.editor || !this.aberta) return;
    this.aberta.texto = texto;
    void this.gravar();
    this.avisar();
  }

  private mostrar(folha: FolhaViva | null, estado?: Estado): void {
    this.recolher();
    // A mesma nota de novo: o editor dela segue ligado.
    if (folha === null || folha !== this.aberta) this.editor = null;
    // Só fica guardada a que ainda tem o que gravar ou decidir.
    for (const f of this.folhas) if (f !== folha && !f.suja && !f.outra) this.folhas.delete(f);
    this.aberta = folha;
    if (folha) this.folhas.add(folha);
    else this.estado = estado ?? { fase: "nada" };
    this.avisar();
  }

  private guardada(raiz: string, caminho: string): FolhaViva | undefined {
    const lugar = mesmoLugar(caminho, this.l.sistema);
    return [...this.folhas].find((f) => f.raiz === raiz && mesmoLugar(f.caminho, this.l.sistema) === lugar);
  }

  async abrir(raiz: string, caminho: string): Promise<void> {
    const vez = ++this.vez;
    void this.gravar();
    const presa = this.guardada(raiz, caminho);
    if (presa) {
      this.mostrar(presa);
      return this.conferir();
    }
    this.mostrar(null, { fase: "abrindo", raiz, caminho });
    let estado: Estado;
    try {
      const bruto = await this.emOrdem(async () => this.arquivos.lerDentro(raiz, juntar(raiz, caminho)));
      if (vez !== this.vez) return;
      if (bruto !== null) return this.mostrar(new FolhaViva(raiz, caminho, bruto, paraOEditor(bruto)));
      estado = { fase: "sumiu", raiz, caminho };
    } catch (e) {
      estado = { fase: "falhou", raiz, caminho, motivo: fraseDoErro(e, this.l.sistema) };
    }
    if (vez === this.vez) this.mostrar(null, estado);
  }

  /** Uma nota que ainda não existe. Ela só nasce no disco com a primeira tecla: aberta e fechada, não deixa rastro. */
  nova(raiz: string, caminho: string, texto: string): void {
    this.vez++;
    void this.gravar();
    this.mostrar(this.guardada(raiz, caminho) ?? new FolhaViva(raiz, caminho, null, texto));
  }

  fechar(): void {
    this.vez++;
    void this.gravar();
    this.mostrar(null);
  }

  /** Leva ao disco tudo o que dá. Nunca falha: o que não foi continua por gravar, com o motivo. */
  gravar(): Promise<void> {
    this.recolher();
    return this.emOrdem(async () => {
      for (const f of [...this.folhas]) await this.gravarUma(f);
    });
  }

  private async gravarUma(f: FolhaViva): Promise<void> {
    // A volta é de quem digitou enquanto gravava, ou de quem achou outro fim de linha no disco.
    for (let volta = 0; volta < 20 && f.suja && !f.outra && !f.sumiu && !f.soLeitura; volta++) {
      const texto = f.texto;
      const depois = paraODisco(f.bruto ?? "", texto);
      try {
        if (await this.arquivos.trocarDentro(f.raiz, f.inteiro, f.bruto, depois)) {
          f.bruto = depois;
          f.noDisco = texto;
          f.motivo = null;
        } else {
          await this.comparar(f);
        }
      } catch (e) {
        f.motivo = fraseDoErro(e, this.l.sistema);
        this.avisar();
        return;
      }
      this.avisar();
    }
  }

  /** Lê o disco e decide: igual, só mudou lá, mudou dos dois lados, ou sumiu. */
  private async comparar(f: FolhaViva): Promise<void> {
    const bruto = await this.arquivos.lerDentro(f.raiz, f.inteiro);
    if (f === this.aberta) this.recolher();
    if (bruto === f.bruto) {
      // Voltou a ser o que era: não há mais o que decidir.
      if (f.outra || f.sumiu) {
        f.outra = null;
        f.sumiu = false;
      }
      return;
    }
    if (bruto === null) {
      f.outra = null;
      f.sumiu = true;
      return;
    }
    const texto = paraOEditor(bruto);
    f.sumiu = false;
    if (texto === f.texto || texto === f.noDisco || !f.suja) {
      const trocar = !f.suja && texto !== f.texto;
      f.outra = null;
      f.bruto = bruto;
      f.noDisco = texto;
      f.motivo = null;
      if (trocar) {
        f.texto = texto;
        if (f === this.aberta) this.editor?.trocar(texto);
      }
      return;
    }
    f.outra = { bruto, texto };
  }

  /** De tempos em tempos e ao voltar para a janela: acha o que mudou por fora e tenta de novo o que falhou. */
  conferir(): Promise<void> {
    return this.emOrdem(async () => {
      const f = this.aberta;
      if (f && (f.bruto !== null || f.outra)) {
        const antes = JSON.stringify(this.retrato(f));
        // Uma leitura que falha agora não muda nada: a próxima tenta de novo.
        await this.comparar(f).catch(() => {});
        if (JSON.stringify(this.retrato(f)) !== antes) this.avisar();
      }
      for (const x of [...this.folhas]) await this.gravarUma(x);
    });
  }

  private emConflito(): FolhaViva {
    const f = this.aberta;
    if (!f?.outra) throw new Error("não há mais o que escolher");
    return f;
  }

  /** Fica o texto do disco; o da pessoa volta pelo Desfazer. */
  ficarComADoDisco(): Desfazer {
    this.recolher();
    const f = this.emConflito();
    const minha = f.texto;
    f.bruto = f.outra!.bruto;
    f.texto = f.noDisco = f.outra!.texto;
    f.outra = null;
    this.editor?.trocar(f.texto);
    this.avisar();
    const doDisco = f.texto;
    return async () => {
      await this.abrir(f.raiz, f.caminho);
      const agora = this.aberta;
      if (!agora || agora.texto !== doDisco) return "A nota mudou depois: ficou como está.";
      agora.texto = minha;
      this.editor?.trocar(minha);
      await this.gravar();
      return "O seu texto voltou para a nota.";
    };
  }

  /** Grava o texto da pessoa por cima do que está no disco; o de lá volta pelo Desfazer. */
  ficarComAMinha(): Promise<Desfazer> {
    this.recolher();
    const f = this.emConflito();
    return this.emOrdem(async () => {
      const deLa = this.emConflito().outra!;
      if (naoEhUtf8(deLa.bruto)) throw new Error("a do disco não está em UTF-8, e gravar por cima perderia letras dela: guarde as duas");
      const texto = f.texto;
      const depois = paraODisco(deLa.bruto, texto);
      if (!(await this.arquivos.trocarDentro(f.raiz, f.inteiro, deLa.bruto, depois))) {
        await this.comparar(f);
        this.avisar();
        throw new Error("a nota mudou de novo no disco: olhe e escolha outra vez");
      }
      f.outra = null;
      f.bruto = depois;
      f.noDisco = texto;
      f.motivo = null;
      this.avisar();
      return () =>
        this.emOrdem(async () => {
          const voltou = await this.arquivos.trocarDentro(f.raiz, f.inteiro, depois, deLa.bruto);
          if (voltou && this.folhas.has(f)) await this.comparar(f);
          this.avisar();
          return voltou ? "O texto do disco voltou para a nota." : "A nota mudou depois: ficou como está.";
        });
    });
  }

  /** O texto da pessoa vai para uma nota ao lado, e a aberta fica com o do disco. Devolve o caminho da nova. */
  guardarAsDuas(quando: string): Promise<string> {
    this.recolher();
    const f = this.emConflito();
    return this.emOrdem(async () => {
      const texto = f.texto;
      const base = `${nomeDaNota(f.caminho)} (o que escrevi em ${quando})`;
      for (let n = 1; n < 100; n++) {
        const caminho = juntar(pastaDaNota(f.caminho), `${base}${n > 1 ? ` ${n}` : ""}.md`);
        if (!(await this.arquivos.trocarDentro(f.raiz, juntar(f.raiz, caminho), null, paraODisco(f.bruto ?? "", texto)))) continue;
        this.recolher();
        // Uma tecla no meio da gravação ainda não está na nota ao lado: a escolha continua aberta.
        if (f.texto !== texto || !f.outra) throw new Error("você escreveu enquanto gravava: escolha de novo");
        f.bruto = f.outra.bruto;
        f.texto = f.noDisco = f.outra.texto;
        f.outra = null;
        if (f === this.aberta) this.editor?.trocar(f.texto);
        this.avisar();
        return caminho;
      }
      throw new Error("já há notas demais com esse nome");
    });
  }

  /** A nota sumiu do lugar: grava de novo onde estava, com o texto que está aqui. */
  gravarDeNovo(): Promise<void> {
    this.recolher();
    const f = this.aberta;
    if (!f?.sumiu) return Promise.resolve();
    return this.emOrdem(async () => {
      const texto = f.texto;
      const depois = paraODisco(f.bruto ?? "", texto);
      if (await this.arquivos.trocarDentro(f.raiz, f.inteiro, null, depois)) {
        f.sumiu = false;
        f.bruto = depois;
        f.noDisco = texto;
        f.motivo = null;
      } else await this.comparar(f);
      this.avisar();
    });
  }

  /** Fecha a nota e larga o que não foi gravado. Só depois do sim da pessoa. */
  largar(): void {
    const f = this.aberta;
    this.editor = null;
    this.aberta = null;
    if (f) this.folhas.delete(f);
    this.fechar();
  }

  /** Leva a nota aberta para outro nome ou outra pasta, com os links acertados. */
  mudar(para: { nome: string } | { pasta: string }, onde: RaizDasNotas, vizinhos: RaizDasNotas[]): Promise<Mudou> {
    const f = this.aberta;
    if (!f || f.raiz !== onde.raiz) return Promise.reject(new Error("a nota não está aberta"));
    return this.semEscrever(f, async () => {
      const m = await mudarANota(this.l, onde, f.caminho, para, vizinhos);
      f.caminho = m.mudanca.para;
      return m;
    });
  }

  desfazerMudanca(m: MudancaNoVault): Promise<string[]> {
    const f = this.guardada(m.raiz, m.para) ?? null;
    return this.semEscrever(f, async () => {
      const ficaram = await desfazerMudanca(this.l, m);
      if (f) f.caminho = m.de;
      return ficaram;
    });
  }

  /** Grava o que falta, prende o editor, mexe no disco e relê o que mexeu. */
  private semEscrever<T>(f: FolhaViva | null, mexer: () => Promise<T>): Promise<T> {
    this.recolher();
    if (f) f.mudando = true;
    this.avisar();
    return this.emOrdem(async () => {
      try {
        for (const x of [...this.folhas]) await this.gravarUma(x);
        if (f && (f.suja || f.outra || f.sumiu || f.bruto === null)) throw new Error("a nota ainda não está gravada");
        const feito = await mexer();
        for (const x of [...this.folhas]) if (x.bruto !== null) await this.comparar(x).catch(() => {});
        return feito;
      } finally {
        if (f) f.mudando = false;
        this.avisar();
      }
    });
  }

  /** Antes de sair do app: grava tudo, ou diz o que ficou. */
  async despejar(): Promise<void> {
    await this.gravar();
    const ficaram = this.porGravar();
    if (ficaram.length === 0) return;
    const nomes = ficaram.slice(0, 3).map((f) => nomeDaNota(f.caminho)).join(", ") + (ficaram.length > 3 ? ` e mais ${ficaram.length - 3}` : "");
    throw new Error(`${ficaram.length === 1 ? "a nota" : "as notas"} ${nomes}: ${POR_QUE[ficaram[0].situacao] ?? ficaram[0].motivo ?? "não foi ao disco"}`);
  }
}

const POR_QUE: Partial<Record<Situacao, string>> = {
  conflito: "mudou no disco enquanto você escrevia, e falta escolher qual fica",
  sumiu: "o arquivo saiu do lugar",
};
