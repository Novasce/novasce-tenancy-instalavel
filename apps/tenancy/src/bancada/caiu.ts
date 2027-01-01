// A sessão que caiu volta sozinha, se a pessoa escolheu isso para o cérebro dela. Cair é
// o app, o computador ou a mão pararem com a sessão aberta; a que a pessoa encerrou, e a
// que fechou junto com o app, não caíram. Volta a última conversa da pasta, e nada se escreve na CLI.
import type { Bancada, SessaoDaBancada } from "./bancada";
import { divideAConversa, opcoesDeRetomar } from "./guardas";

/**
 * Depois de `restaurar`. Na dúvida, a sessão fica com a faixa de retomar: outra conversa
 * da mesma IA na pasta, a CLI que não aceita retomar, um processo de antes ainda de pé.
 */
export async function voltarAsQueCairam(bancada: Bancada, o: { continua(s: SessaoDaBancada): Promise<boolean>; restouProcesso: boolean }): Promise<string[]> {
  const voltaram: string[] = [];
  for (const s of bancada.sessoes()) {
    if (s.pendencia?.tipo !== "retomar" || !bancada.cairam.delete(s.id) || o.restouProcesso) continue;
    const pendencia = s.pendencia;
    if (divideAConversa(bancada, s) || !(await o.continua(s))) continue;
    const opcoes = await opcoesDeRetomar(bancada, s).catch(() => null);
    // No meio da espera, a pessoa pode ter aberto a sessão ou outra na mesma pasta, ou mudado a escolha.
    if (!opcoes || s.pendencia !== pendencia || divideAConversa(bancada, s) || !(await o.continua(s)) || s.pendencia !== pendencia) continue;
    await bancada.reabrir(s.id, opcoes);
    if (s.terminal) voltaram.push(s.nome);
    else {
      s.pendencia ??= pendencia;
      bancada.avisar();
    }
  }
  // O recado de erro que já estava no pé (a conta, o modelo) fica.
  if (voltaram.length && !bancada.recadoAtual?.erro) bancada.recado(fraseDasQueVoltaram(voltaram), false);
  return voltaram;
}

/** A CLI reabre a última conversa da pasta, e quem usou a mesma IA ali por fora do app deixou outra: o recado diz isso. */
export function fraseDasQueVoltaram(nomes: string[]): string {
  if (nomes.length === 1) return `${nomes[0]} tinha caído e voltou sozinha, na última conversa da pasta dela. Confira se é a mesma.`;
  return `${nomes.length} sessões tinham caído e voltaram sozinhas, cada uma na última conversa da pasta dela. Confira se são as mesmas.`;
}
