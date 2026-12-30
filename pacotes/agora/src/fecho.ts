// Fechar o dia, só neste computador. O plano mostra antes o que faz e o que fica;
// o fecho que grava no Tenancy é no web.
export interface SessaoNoFecho {
  id: string;
  nome: string;
  motor: string;
  /** "pronta": já deixou a passagem em continuar/. */
  situacao: "trabalhando" | "pronta" | "parada" | "esperando" | "pediu-permissao" | "terminal";
}
export type AcaoDoFecho = { tipo: "fechar"; sessao: string } | { tipo: "pedir-passagem"; sessao: string };
export interface LinhaDoFecho {
  id: string;
  titulo: string;
  apoio: string;
  acao: AcaoDoFecho;
}
export interface PlanoDoFecho {
  faz: LinhaDoFecho[];
  fica: { id: string; titulo: string; apoio: string }[];
  rodando: SessaoNoFecho[];
}

export const NAO_FAZ = "Não faz: mesclar, subir para a produção, publicar nem falar com cliente sem você.";
export const PEDIDO_DE_PASSAGEM = "Fechando o dia: grave a passagem desta sessão (onde parou, o que falta e o próximo passo) e me avise. Não feche nada.";

export function planoDoFecho(o: {
  sessoes: SessaoNoFecho[];
  notasSemVersao: number;
  foraDaPrincipal: { repo: string; branch: string; commits: number }[];
  enviosASair: number;
}): PlanoDoFecho {
  const na = (...s: SessaoNoFecho["situacao"][]) => o.sessoes.filter((x) => s.includes(x.situacao));
  const n = o.notasSemVersao;
  return {
    faz: [
      ...na("pronta").map((s): LinhaDoFecho => ({ id: `fechar-${s.id}`, titulo: `Fechar ${s.nome}`, apoio: "Pronta para continuar.", acao: { tipo: "fechar", sessao: s.id } })),
      ...na("parada", "esperando").map((s): LinhaDoFecho => ({
        id: `passagem-${s.id}`,
        titulo: `Deixar pronta para continuar: ${s.nome}`,
        apoio: s.situacao === "parada" ? "Parada, ainda não está pronta para continuar." : "Espera você. Ao ficar pronta para continuar, a sessão anota onde parou.",
        acao: { tipo: "pedir-passagem", sessao: s.id },
      })),
    ],
    fica: [
      ...na("pediu-permissao").map((s) => ({ id: `permissao-${s.id}`, titulo: `Espera a sua resposta: ${s.nome}`, apoio: "Pediu permissão: responda na sessão." })),
      ...(n > 0 ? [{ id: "notas", titulo: `Suas notas têm ${n} arquivo${n === 1 ? "" : "s"} sem versão salva`, apoio: "Peça à sua IA para conferir e salvar." }] : []),
      ...o.foraDaPrincipal.map((r) => ({
        id: `fora-${r.repo}-${r.branch}`,
        titulo: `Fora da principal, fica: ${r.repo}`,
        apoio: `${r.branch}, ${r.commits === 1 ? "1 versão salva" : `${r.commits} versões salvas`} que a versão principal não tem.`,
      })),
      ...(o.enviosASair > 0 ? [{ id: "envios", titulo: `${o.enviosASair} envio${o.enviosASair === 1 ? "" : "s"} a sair`, apoio: "Mandar é com você." }] : []),
    ],
    rodando: na("trabalhando"),
  };
}

export function fraseDoFecho(marcadas: number, rodando: number): string {
  if (!marcadas) return "Nada marcado para fazer neste computador.";
  const faz = marcadas === 1 ? "o marcado" : `os ${marcadas} marcados`;
  return `Arrumar este computador faz ${faz}${rodando ? ` e deixa ${rodando === 1 ? "1" : `os ${rodando}`} rodando` : ""}.`;
}
