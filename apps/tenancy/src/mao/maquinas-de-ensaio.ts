// As máquinas do ensaio, no formato das duas rotas da pessoa. Nomes inventados.
const ha = (agora: number, min: number) => new Date(agora - min * 60_000).toISOString();

export function maquinasDeEnsaio(agora: number): Record<string, unknown> {
  const maquina = (id: string, name: string, lastSignalAt: string | null, status = "ATIVA") => ({ id, name, role: null, sistema: "LINUX", formato: "DESKTOP", papel: "PESSOAL", status, lastSignalAt });
  const lista = (id: string, nome: string, vistoEm: string | null, mais: object = {}) => ({ id, nome, sede: false, vistoEm, fotoVelha: false, semFotoRecente: vistoEm === null, sessoes: [], trabalhando: 0, paradas: 0, ...mais });
  const sessao = (titulo: string | null, estado: string, motivo: string | null, desde: string, restrita = false) => ({ titulo, restrita, estado, motivo, desde, remoto: false, destaque: motivo !== "terminou" });
  return {
    "/os/me/maquinas": [
      maquina("m-oficina", "Mesa da oficina", ha(agora, 1)),
      maquina("m-viagem", "Notebook de viagem", ha(agora, 47)),
      maquina("m-estante", "Computador da estante", ha(agora, 2900)),
      maquina("m-nova", "Mesa nova", null, "A_CONFIRMAR"),
    ],
    "/os/me/esperam-voce": {
      maquinas: [
        lista("m-oficina", "Mesa da oficina", ha(agora, 1), { trabalhando: 2, sessoes: [sessao("Catálogo de outono", "aprovacao", "licenca", ha(agora, 12)), sessao(null, "pergunta", "pergunta", ha(agora, 30), true)] }),
        lista("m-viagem", "Notebook de viagem", ha(agora, 47), { fotoVelha: true, sessoes: [sessao("Página de contato", "parada", "terminou", ha(agora, 60))] }),
        lista("m-estante", "Computador da estante", ha(agora, 2900), { fotoVelha: true, semFotoRecente: true }),
      ],
      lidoEm: new Date(agora).toISOString(),
    },
  };
}
