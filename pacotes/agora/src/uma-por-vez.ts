// Uma por vez: a lista do Agora percorrida um item de cada vez. O item da vez é
// sempre o primeiro da fila ainda sem desfecho.
import { ETAPAS, etapaDe, ordemDaTela, type ItemDoAgora } from "./agora";

export const POR_PASSADA = 15;
type Desfecho = "feito" | "depois" | "descartado";
export type Forma = "vez" | "falta" | "falta-trava" | Desfecho;

export class UmaPorVez {
  private itens = new Map<string, ItemDoAgora>();
  private desfechos = new Map<string, Desfecho>();
  private novos = new Set<string>();
  private ultimoDescarte: string | null = null;
  /** O que a última leitura trazia, para saber o que chegou e o que saiu. */
  private presentes: Set<string>;
  fila: string[];
  /** Quantos ficaram para a próxima passada. */
  readonly deFora: number;
  volta = 1;
  /** A pessoa saiu para resolver em outra tela; a próxima espera o Continuar. */
  emPausa = false;

  constructor(itens: ItemDoAgora[]) {
    const ordem = ordemDaTela(itens);
    const da = ordem.slice(0, POR_PASSADA);
    this.deFora = ordem.length - da.length;
    this.fila = da.map((i) => i.id);
    for (const i of da) this.itens.set(i.id, i);
    this.presentes = new Set(ordem.map((i) => i.id));
  }

  get atual(): string | null {
    return this.fila.find((id) => !this.desfechos.has(id)) ?? null;
  }
  get itemDaVez(): ItemDoAgora | null {
    return this.atual === null ? null : this.itens.get(this.atual)!;
  }
  get contagem(): string {
    return this.atual === null ? "" : `${this.fila.indexOf(this.atual) + 1} de ${this.fila.length}`;
  }
  get faltamOsDeDepois(): number {
    return this.quantos("depois");
  }
  get terminou(): boolean {
    return this.atual === null && this.faltamOsDeDepois === 0;
  }
  get feitos(): number {
    return this.quantos("feito");
  }
  get descartados(): number {
    return this.quantos("descartado");
  }
  get decididas(): number {
    return this.feitos + this.descartados;
  }
  get podeDesfazer(): boolean {
    return this.ultimoDescarte !== null;
  }
  /** O que não volta atrás não se descarta. */
  get travado(): boolean {
    return this.itemDaVez?.alcance != null;
  }

  get passos(): { id: string; forma: Forma; novo: boolean }[] {
    const vez = this.atual;
    return this.fila.map((id) => ({
      id,
      forma: this.desfechos.get(id) ?? (id === vez ? "vez" : this.itens.get(id)!.alcance != null ? "falta-trava" : "falta"),
      novo: this.novos.has(id),
    }));
  }

  /** Uma pá do catavento por etapa sem nada pendente. */
  get pasAcesas(): number {
    return ETAPAS.filter((e) => {
      const daEtapa = this.fila.filter((id) => etapaDe(this.itens.get(id)!) === e);
      return daEtapa.length > 0 && daEtapa.every((id) => this.desfechos.has(id) && this.desfechos.get(id) !== "depois");
    }).length;
  }

  private quantos(d: Desfecho): number {
    return [...this.desfechos.values()].filter((x) => x === d).length;
  }

  fazer(pausa = false) {
    this.decidir("feito");
    this.emPausa = pausa && this.atual !== null;
  }
  adiar() {
    this.decidir("depois");
  }
  descartar(): boolean {
    const id = this.atual;
    if (id === null || this.travado) return false;
    this.decidir("descartado");
    this.ultimoDescarte = id;
    return true;
  }
  /** Só o último descarte volta; fazer ou adiar em seguida encerra a chance. */
  desfazer(): boolean {
    if (this.ultimoDescarte === null) return false;
    this.desfechos.delete(this.ultimoDescarte);
    this.ultimoDescarte = null;
    return true;
  }
  private decidir(d: Desfecho) {
    const id = this.atual;
    if (id === null) return;
    this.desfechos.set(id, d);
    this.ultimoDescarte = null;
  }

  continuar() {
    this.emPausa = false;
  }

  segundaVolta() {
    if (!this.faltamOsDeDepois) return;
    for (const [id, d] of [...this.desfechos]) if (d === "depois") this.desfechos.delete(id);
    this.volta += 1;
    this.ultimoDescarte = null;
  }

  /** O que chega no meio não fura a vez: a permissão vai logo depois, o resto no fim. */
  chegou(i: ItemDoAgora) {
    if (this.itens.has(i.id)) return;
    this.itens.set(i.id, i);
    this.novos.add(i.id);
    const vez = this.atual;
    if (i.tipo === "pergunta" && vez !== null) this.fila.splice(this.fila.indexOf(vez) + 1, 0, i.id);
    else this.fila.push(i.id);
  }

  /** Resolvido fora daqui conta como feito, até o que estava para depois. */
  sumiu(id: string) {
    const d = this.desfechos.get(id);
    if (this.itens.has(id) && (d === undefined || d === "depois")) this.desfechos.set(id, "feito");
  }

  /** A lista de uma leitura nova: o que saiu foi resolvido fora, o que apareceu entra. */
  sincronizar(itens: ItemDoAgora[]) {
    const agora = new Set(itens.map((i) => i.id));
    for (const id of this.presentes) if (!agora.has(id)) this.sumiu(id);
    for (const i of ordemDaTela(itens)) {
      const ja = this.presentes.has(i.id);
      if (this.itens.has(i.id)) {
        this.itens.set(i.id, i);
        if (!ja) this.chegouDeNovo(i);
      } else if (!ja) this.chegou(i);
    }
    this.presentes = agora;
  }

  /** O que já estava feito e voltou a esperar entra no fim, como novo. */
  chegouDeNovo(i: ItemDoAgora) {
    if (this.desfechos.get(i.id) !== "feito") return;
    this.desfechos.delete(i.id);
    this.itens.set(i.id, i);
    this.novos.add(i.id);
    this.fila = [...this.fila.filter((x) => x !== i.id), i.id];
  }
}

/** "Os 7 em 7 min 40 s: 6 decididos, 1 descartado de hoje." */
export function fraseDoFim(r: { feitos: number; descartados: number; ms: number }): string {
  const n = r.feitos + r.descartados;
  const s = Math.floor(r.ms / 1000);
  const tempo = s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
  const partes = [
    ...(r.feitos ? [`${r.feitos} decidido${r.feitos === 1 ? "" : "s"}`] : []),
    ...(r.descartados ? [`${r.descartados} descartado${r.descartados === 1 ? "" : "s"} de hoje`] : []),
  ];
  return `${n === 1 ? "1" : `Os ${n}`} em ${tempo}: ${partes.join(", ")}.`;
}
