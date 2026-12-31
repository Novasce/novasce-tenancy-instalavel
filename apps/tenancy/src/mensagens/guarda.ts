// Onde o texto não enviado fica: na mesma pasta dos rascunhos das notas (só o usuário lê), num
// arquivo com nome próprio. Cada um lê só o seu.
import type { DiscoDosRascunhos } from "@novasce/mensagens";
import type { MaoDosRascunhos } from "@novasce/notas";

const ARQUIVO = "mensagens";
/** Duas aberturas que caíram deixam dois: a mão põe um número no nome do segundo. */
const meu = (id: string): boolean => /^mensagens\d*$/.test(id);

export function discoDasMensagens(mao: MaoDosRascunhos): DiscoDosRascunhos {
  let sobras: string[] = [];
  const gravar = async (linhas: string[]) => {
    await (linhas.length ? mao.comecar(ARQUIVO, linhas) : mao.apagar(ARQUIVO));
    for (const id of sobras) await mao.apagar(id);
    sobras = [];
  };
  return {
    async ler() {
      const lidos = (await mao.ler()).filter((r) => meu(r.id));
      const linhas = lidos.flatMap((r) => r.linhas);
      const tortos = lidos.filter((r) => !r.inteiro);
      sobras = lidos.filter((r) => r.inteiro && r.id !== ARQUIVO).map((r) => r.id);
      // O que não se lê sai do caminho com outro nome, e o começo que se leu volta num arquivo novo.
      for (const r of tortos) await mao.separar(r.id);
      if (tortos.length && linhas.length) await gravar(linhas);
      return linhas;
    },
    gravar,
  };
}

/** Os rascunhos das notas, sem o arquivo das mensagens. */
export const soDasNotas = (mao: MaoDosRascunhos): MaoDosRascunhos => ({ ...mao, ler: async () => (await mao.ler()).filter((r) => !meu(r.id)) });
