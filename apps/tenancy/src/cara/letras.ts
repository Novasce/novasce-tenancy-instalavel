// As letras da cara nova ficam no pacote do app. Quem vai desenhar com elas espera que
// cheguem do disco, para o texto não trocar de largura com a tela já aberta.
const LETRAS = ['400 15px "Inter Tight"', 'italic 400 30px "Instrument Serif"'];
const PRAZO_MS = 400;

/** Nunca falha nem segura a tela: sem as letras, a página abre com a reserva do sistema. */
export async function prepararLetras(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  const prazo = new Promise<void>((f) => setTimeout(f, PRAZO_MS));
  await Promise.race([Promise.all(LETRAS.map((l) => document.fonts.load(l))).then(() => {}, () => {}), prazo]);
}
