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
import { Copia, lerRascunho, type MeiosDoRascunho, type Rascunho } from "./rascunho";
import { naoEhUtf8, paraODisco, paraOEditor } from "./texto";

export type Situacao = "nova" | "gravada" | "por-gravar" | "erro" | "conflito" | "sumiu" | "so-leitura" | "recuperada";

/** Quanto a gravação da nota espera pela cópia do rascunho. Disco parado não segura mais que isto. */
export const ESPERAR_A_COPIA_MS = 1_000;

export interface Folha {
  /** A mesma enquanto a nota está aberta, também depois de mudar de nome. */
  readonly id: number;
  readonly raiz: string;
  readonly caminho: string;
  /** Como está no editor. */
  readonly texto: string;
  readonly situacao: Situacao;
  /** Por que não gravou, ou por que a nota do texto recuperado não abriu. */
  readonly motivo: string | null;
  /** No conflito e no texto recuperado, o que está no disco. */
  readonly doDisco: string | null;
  /** O texto voltou de um rascunho, digitado nesta hora: nada se grava até a pessoa escolher. */
  readonly recuperada: number | null;
  /** O que não foi ao disco tem cópia, e volta se o app cair. */
  readonly comCopia: boolean;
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

type Pendente = Rascunho & { copia: Copia | null };

export interface PorRecuperar {
  raiz: string;
  caminho: string;
  quando: number;
}

/** A saída foi recusada. `comCopia`: o que não gravou volta na próxima abertura. */
export class NaoGravou extends Error {
  constructor(motivo: string, readonly comCopia: boolean) {
    super(motivo);
  }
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
  copia: Copia | null = null;
  /** Chegou tecla enquanto a cópia ia para o disco. */
  copiarDeNovo = false;
  /** O rascunho de onde o texto veio, enquanto a pessoa não escolhe. */
  rascunho: Rascunho | null = null;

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
    if (this.outra) return this.outra.texto;
    return this.rascunho && !this.sumiu && !this.motivo && this.bruto !== null ? this.noDisco : null;
  }
  get recuperada(): number | null {
    return this.rascunho?.quando ?? null;
  }
  get comCopia(): boolean {
    return !!this.copia?.existe && !this.copia.falhou;
  }
  /** Há texto que só está aqui. */
  get temOQuePerder(): boolean {
    return this.suja || !!this.outra || !!this.rascunho;
  }
  get situacao(): Situacao {
    if (this.outra) return "conflito";
    if (this.sumiu) return "sumiu";
    if (this.rascunho) return "recuperada";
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
  /** O que voltou da outra abertura e a pessoa ainda não abriu, do mais novo ao mais velho. */
  private pendentes: Pendente[] = [];
  private trouxe: Promise<{ ilegiveis: string[] }> | null = null;

  constructor(
    private l: Lugares,
    private rascunhos: MeiosDoRascunho | null = null,
  ) {}

  private get arquivos(): Arquivos {
    return this.l.arquivos;
  }

  ouvir(f: () => void): () => void {
    this.ouvintes.add(f);
    return () => void this.ouvintes.delete(f);
  }
  private avisar(): void {
    // A cópia só vive enquanto há o que perder.
    for (const f of this.folhas) if (!f.temOQuePerder) void f.copia?.apagar();
    // Um objeto novo a cada aviso: quem desenha compara pela identidade.
    if (this.aberta) this.estado = { fase: "aberta", folha: this.retrato(this.aberta) };
    for (const f of [...this.ouvintes]) f();
  }
  private retrato(f: FolhaViva): Folha {
    const { id, raiz, caminho, texto, situacao, motivo, doDisco, mudando, recuperada, comCopia } = f;
    return { id, raiz, caminho, texto, situacao, motivo, doDisco, mudando, recuperada, comCopia };
  }

  ver = (): Estado => this.estado;

  /** As notas com texto que não está no disco, a aberta também. O recuperado não entra: espera a pessoa. */
  porGravar(): Folha[] {
    this.recolher();
    return [...this.folhas].filter((f) => f.suja && !f.rascunho).map((f) => this.retrato(f));
  }

  /** Os textos que voltaram de um rascunho e esperam a pessoa escolher. */
  porRecuperar(): PorRecuperar[] {
    const abertas = [...this.folhas].flatMap((f) => (f.rascunho ? [{ raiz: f.raiz, caminho: f.caminho, quando: f.rascunho.quando }] : []));
    return [...abertas, ...this.pendentes.map(({ raiz, caminho, quando }) => ({ raiz, caminho, quando }))];
  }

  /**
   * Lê uma vez os rascunhos que outra abertura deixou. Nada vai às notas: o que já está no disco
   * sai da lista, o resto espera a pessoa. Devolve os nomes dos arquivos que não se leram inteiros.
   */
  trazerRascunhos(): Promise<{ ilegiveis: string[] }> {
    return (this.trouxe ??= this.trazer());
  }

  private async trazer(): Promise<{ ilegiveis: string[] }> {
    const ilegiveis: string[] = [];
    if (!this.rascunhos) return { ilegiveis };
    const { mao } = this.rascunhos;
    for (const lido of await mao.ler()) {
      const r = lerRascunho(lido);
      const inteiro = r !== null && lido.inteiro;
      if (!inteiro) ilegiveis.push(await mao.separar(lido.id).catch(() => lido.id));
      if (!r) continue;
      // Gravou e caiu antes de apagar a cópia: não há o que perguntar. Sem conseguir ler, fica.
      const bruto = await this.lerDoDisco(r).catch(() => null);
      const naNota = bruto !== null && paraOEditor(bruto) === r.texto;
      if (!inteiro) {
        // O começo que se leu vale: volta num arquivo novo.
        if (!naNota) this.repor(r);
      } else if (naNota) await mao.apagar(r.id).catch(() => {});
      else this.pendentes.push({ ...r, copia: this.novaCopia(r) });
    }
    this.pendentes.sort((a, b) => b.quando - a.quando);
    this.avisar();
    return { ilegiveis };
  }

  private async lerDoDisco(n: { raiz: string; caminho: string }): Promise<string | null> {
    return this.arquivos.lerDentro(n.raiz, juntar(n.raiz, n.caminho));
  }

  private novaCopia(lido?: Rascunho): Copia | null {
    return this.rascunhos && new Copia(this.rascunhos, lido);
  }

  /** Um texto volta a esperar pela pessoa, com cópia nova no disco. */
  private repor(r: Omit<Rascunho, "id">): void {
    const copia = this.novaCopia();
    void copia?.guardar(r, paraOEditor(r.base), r.texto);
    this.pendentes.unshift({ ...r, id: "", copia });
  }

  /** Copia o texto que ainda não foi à nota. Uma por vez: a tecla que chega no meio vai logo em seguida. */
  rascunhar(): void {
    this.recolher();
    const f = this.aberta;
    if (!f?.suja) return;
    if (f.copia?.ocupada) f.copiarDeNovo = true;
    else this.copiar(f);
  }

  private copiar(f: FolhaViva): void {
    if (!this.rascunhos) return;
    f.copia ??= this.novaCopia()!;
    f.copia.aoAndar = (mudou) => {
      if (f.copiarDeNovo && !f.copia!.ocupada) {
        f.copiarDeNovo = false;
        if (f === this.aberta) this.recolher();
        if (f.suja) this.copiar(f);
      }
      if (mudou) this.avisar();
    };
    void f.copia.guardar({ raiz: f.raiz, caminho: f.caminho, nova: f.bruto === null, base: f.bruto ?? f.noDisco }, f.noDisco, f.texto);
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
    // Antes da fila: se o disco das notas demora, a cópia já foi.
    this.rascunhar();
    void this.gravar();
    this.avisar();
  }

  private mostrar(folha: FolhaViva | null, estado?: Estado): void {
    this.recolher();
    // A mesma nota de novo: o editor dela segue ligado.
    if (folha === null || folha !== this.aberta) this.editor = null;
    // Só fica guardada a que ainda tem o que gravar ou decidir.
    for (const f of this.folhas) {
      if (f === folha || f.temOQuePerder) continue;
      this.folhas.delete(f);
      void f.copia?.apagar();
    }
    this.aberta = folha;
    if (folha) this.folhas.add(folha);
    else this.estado = estado ?? { fase: "nada" };
    this.avisar();
  }

  private daNota(raiz: string, caminho: string): (x: { raiz: string; caminho: string }) => boolean {
    const lugar = mesmoLugar(caminho, this.l.sistema);
    return (x) => x.raiz === raiz && mesmoLugar(x.caminho, this.l.sistema) === lugar;
  }
  private guardada(raiz: string, caminho: string): FolhaViva | undefined {
    return [...this.folhas].find(this.daNota(raiz, caminho));
  }

  async abrir(raiz: string, caminho: string): Promise<void> {
    const vez = ++this.vez;
    void this.gravar();
    const presa = this.guardada(raiz, caminho);
    const pendente = this.pendentes.find(this.daNota(raiz, caminho));
    if (presa && (presa.temOQuePerder || !pendente)) {
      this.mostrar(presa);
      return this.conferir();
    }
    this.mostrar(null, { fase: "abrindo", raiz, caminho });
    if (pendente) return this.abrirPendente(pendente, vez);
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

  /** Abre o texto que voltou de um rascunho. Nada se grava: a tela pergunta o que fazer com ele. */
  private async abrirPendente(p: Pendente, vez: number): Promise<void> {
    const f = new FolhaViva(p.raiz, p.caminho, p.nova ? null : p.base, paraOEditor(p.base));
    f.texto = p.texto;
    f.rascunho = p;
    f.copia = p.copia;
    await this.emOrdem(() => this.comparar(f));
    if (vez !== this.vez) return;
    this.pendentes = this.pendentes.filter((x) => x !== p);
    this.mostrar(f);
  }

  /** Uma nota que ainda não existe. Ela só nasce no disco com a primeira tecla: aberta e fechada, não deixa rastro. */
  nova(raiz: string, caminho: string, texto: string): void {
    if (this.pendentes.some(this.daNota(raiz, caminho))) return void this.abrir(raiz, caminho);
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
    for (let volta = 0; volta < 20 && f.suja && !f.outra && !f.sumiu && !f.rascunho && !f.soLeitura; volta++) {
      // A cópia vai antes: se o app cair no meio da gravação, o texto está num dos dois.
      this.copiar(f);
      await f.copia?.assentar(ESPERAR_A_COPIA_MS);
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
    if (f.rascunho) return this.compararORecuperado(f, f.rascunho);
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

  /** O texto recuperado contra o disco. Aqui nada se grava nem se resolve sozinho, a não ser que já esteja lá. */
  private async compararORecuperado(f: FolhaViva, r: Rascunho): Promise<void> {
    let bruto: string | null;
    try {
      bruto = await this.lerDoDisco(f);
      // A nota que nunca foi ao disco não precisa da pasta: ela pode nascer agora (conta nova).
      f.motivo = bruto === null && f.bruto !== null && !(await this.arquivos.existe(f.raiz)) ? "a pasta dela não está neste computador agora" : null;
    } catch (e) {
      f.motivo = fraseDoErro(e, this.l.sistema);
      return;
    }
    if (f === this.aberta) this.recolher();
    f.outra = null;
    f.sumiu = bruto === null && f.motivo === null && f.bruto !== null;
    if (bruto === null) return;
    const texto = paraOEditor(bruto);
    if (texto === f.texto || texto === f.noDisco || r.passouPor(texto)) {
      f.bruto = bruto;
      f.noDisco = texto;
      if (texto === f.texto) f.rascunho = null;
    } else f.outra = { bruto, texto };
  }

  /** De tempos em tempos e ao voltar para a janela: acha o que mudou por fora e tenta de novo o que falhou. */
  conferir(): Promise<void> {
    return this.emOrdem(async () => {
      const f = this.aberta;
      if (f && (f.bruto !== null || f.outra || f.rascunho)) {
        const antes = JSON.stringify(this.retrato(f));
        // Uma leitura que falha agora não muda nada: a próxima tenta de novo.
        await this.comparar(f).catch(() => {});
        if (JSON.stringify(this.retrato(f)) !== antes) this.avisar();
      }
      for (const x of this.folhas) if (x.suja && x.copia?.falhou) this.copiar(x);
      for (const x of [...this.folhas]) await this.gravarUma(x);
    });
  }

  /** O texto recuperado vai para a nota. Devolve como desfazer; a nota que nasce agora fica. */
  recuperar(): Promise<Desfazer | null> {
    this.recolher();
    const f = this.aberta;
    if (!f?.rascunho) return Promise.reject(new Error("não há mais o que recuperar"));
    return this.emOrdem(async () => {
      try {
        await this.comparar(f);
        // Já estava lá: não há o que gravar nem o que desfazer.
        if (!f.rascunho) return null;
        if (f.motivo) throw new Error(f.motivo);
        if (f.outra || f.sumiu) throw new Error("a nota mudou no disco: olhe e escolha");
        const antes = f.bruto;
        const texto = f.texto;
        const depois = paraODisco(antes ?? "", texto);
        if (!(await this.arquivos.trocarDentro(f.raiz, f.inteiro, antes, depois))) {
          await this.comparar(f);
          throw new Error("a nota mudou no disco: olhe e escolha");
        }
        const { quando } = f.rascunho;
        f.rascunho = null;
        f.bruto = depois;
        f.noDisco = texto;
        if (antes === null) return null;
        return async () => {
          if (!(await this.emOrdem(async () => this.arquivos.trocarDentro(f.raiz, f.inteiro, depois, antes)))) return "A nota mudou depois: ficou como está.";
          // O texto não se perde ao desfazer: volta a esperar pela pessoa.
          await this.esperarDeNovo({ raiz: f.raiz, caminho: f.caminho, nova: false, base: antes, texto, quando });
          return "A nota voltou a ser a do disco, e o seu texto continua à espera.";
        };
      } finally {
        this.avisar();
      }
    });
  }

  /** Larga o que não foi ao disco. A nota, se existe, reabre como está lá; o texto volta pelo Desfazer. */
  descartar(): Desfazer {
    this.recolher();
    const f = this.aberta;
    if (!f) throw new Error("nenhuma nota aberta");
    const { raiz, caminho, texto } = f;
    const base = f.bruto ?? f.noDisco;
    const quando = f.rascunho?.quando ?? this.rascunhos?.agora() ?? 0;
    const existe = f.bruto !== null && !f.sumiu && !f.motivo;
    this.largar();
    if (existe) void this.abrir(raiz, caminho);
    return async () => {
      await this.esperarDeNovo({ raiz, caminho, nova: f.bruto === null, base, texto, quando });
      return "O texto voltou. Ele ainda não está na nota.";
    };
  }

  private esperarDeNovo(r: Omit<Rascunho, "id" | "passouPor">): Promise<void> {
    const doComeco = paraOEditor(r.base);
    this.repor({ ...r, passouPor: (t) => t === doComeco });
    return this.abrir(r.raiz, r.caminho);
  }

  private voltarAoDisco(f: FolhaViva, antes: string, depois: string): Desfazer {
    return () =>
      this.emOrdem(async () => {
        const voltou = await this.arquivos.trocarDentro(f.raiz, f.inteiro, depois, antes);
        if (voltou && this.folhas.has(f)) await this.comparar(f);
        this.avisar();
        return voltou ? "O texto do disco voltou para a nota." : "A nota mudou depois: ficou como está.";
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
    f.rascunho = null;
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
      f.rascunho = null;
      f.bruto = depois;
      f.noDisco = texto;
      f.motivo = null;
      this.avisar();
      return this.voltarAoDisco(f, deLa.bruto, depois);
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
        f.rascunho = null;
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
        f.rascunho = null;
        f.bruto = depois;
        f.noDisco = texto;
        f.motivo = null;
      } else await this.comparar(f);
      this.avisar();
    });
  }

  private largar(): void {
    const f = this.aberta;
    this.editor = null;
    this.aberta = null;
    if (f) {
      this.folhas.delete(f);
      void f.copia?.apagar();
    }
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
    await Promise.all([...this.folhas, ...this.pendentes].map((f) => f.copia?.assentar(ESPERAR_A_COPIA_MS)));
    if (ficaram.length === 0) return;
    const nomes = ficaram.slice(0, 3).map((f) => nomeDaNota(f.caminho)).join(", ") + (ficaram.length > 3 ? ` e mais ${ficaram.length - 3}` : "");
    const motivo = `${ficaram.length === 1 ? "a nota" : "as notas"} ${nomes}: ${POR_QUE[ficaram[0].situacao] ?? ficaram[0].motivo ?? "não foi ao disco"}`;
    throw new NaoGravou(motivo, ficaram.every((f) => f.comCopia));
  }
}

const POR_QUE: Partial<Record<Situacao, string>> = {
  conflito: "mudou no disco enquanto você escrevia, e falta escolher qual fica",
  sumiu: "o arquivo saiu do lugar",
};
