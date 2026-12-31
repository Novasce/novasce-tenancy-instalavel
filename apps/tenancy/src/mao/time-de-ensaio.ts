// Os pedidos e as enquetes do time, de mentira: lembram o que responderam neles, com as mesmas
// respostas da API, para o Agora do ensaio responder de verdade e a leitura seguinte mostrar.
import type { Pedido, Resposta } from "@novasce/tenancy";

const ok = (data: unknown): Resposta => ({ status: 200, corpo: JSON.stringify({ data, message: "ok" }) });
const http = (status: number, message: string): Resposta => ({ status, corpo: JSON.stringify({ message }) });

export function timeDeEnsaio(agora: number): (p: Pedido, rota: string) => Resposta | null {
  const dia = (n: number) => `${new Date(agora + n * 86_400_000).toISOString().slice(0, 10)}T00:00:00.000Z`;
  const pedido = (id: string, nome: string, kind: string, de: number, ate: number) => ({ id, personId: `g-${id}`, kind, status: "PENDENTE", startsOn: dia(de), endsOn: dia(ate), days: ate - de + 1, reason: null, createdAt: dia(-1), person: { id: `g-${id}`, name: nome, managerId: null } });
  const pedidos = [pedido("f-1", "Rui Prado", "FOLGA", 9, 10), pedido("f-2", "Ana Luz", "FERIAS", 30, 39)];
  const enquete = (id: string, title: string, options: string[]) => ({ id, title, options: options.map((label, n) => ({ id: `o${n + 1}`, label })), minha: null as Record<string, string> | null });
  const enquetes = [enquete("e-1", "O encontro do mês: onde vai ser?", ["Na sede", "Na praia", "Tanto faz"]), enquete("e-2", "Que horário fica melhor para a conversa de segunda?", ["Logo cedo, antes das nove", "No fim da tarde, depois das cinco"])];
  const cabeca = (e: (typeof enquetes)[number]) => ({ id: e.id, title: e.title, intro: null, status: "open", createdBy: { id: "p-ana", name: "Ana Luz" }, createdAt: dia(-1), closesAt: `${dia(3).slice(0, 10)}T21:00:00.000Z`, closedAt: null, isCreator: false, isParticipant: true });

  return (p, rota) => {
    const corpo = JSON.parse(p.corpo ?? "{}") as { approve?: boolean; answers?: Record<string, string> };
    const [, qual, id, verbo] = /^\/(absences|team-polls)(?:\/([^/?]+))?(?:\/(decide|answer))?$/.exec(rota) ?? [];
    if (qual === "absences") {
      if (id === "pending") return ok(pedidos.filter((x) => x.status === "PENDENTE"));
      const f = pedidos.find((x) => x.id === id);
      if (!f) return http(404, "Ausência não encontrada");
      if (p.metodo === "GET") return ok({ ausencia: f, minha: false, podeDecidir: f.status === "PENDENTE" });
      if (p.metodo !== "PATCH" || verbo !== "decide") return http(404, "Not Found");
      if (f.status !== "PENDENTE") return http(409, "Este pedido já foi decidido.");
      f.status = corpo.approve ? "APROVADA" : "RECUSADA";
      return ok(f);
    }
    if (qual === "team-polls") {
      if (!id) return ok(enquetes.map((e) => ({ ...cabeca(e), questionCount: 1, myAnswerAt: e.minha ? dia(0) : null })));
      const e = enquetes.find((x) => x.id === id);
      if (!e) return http(404, "Enquete não encontrada");
      if (p.metodo === "GET") return ok({ ...cabeca(e), canAnswer: true, myAnswer: e.minha && { answers: e.minha }, config: { context: [], questions: [{ id: "q1", kind: "single", title: e.title, options: e.options }] } });
      if (p.metodo !== "PUT" || verbo !== "answer") return http(404, "Not Found");
      e.minha = corpo.answers ?? null;
      return ok({ answeredAt: dia(0) });
    }
    return null;
  };
}
