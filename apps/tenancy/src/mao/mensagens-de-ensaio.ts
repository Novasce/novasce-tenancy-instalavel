// As conversas de mentira do ensaio: canais, diretas, um grupo, uma arquivada e uma de fora da empresa.
import { ServidorDasMensagens } from "@novasce/mensagens/src/ensaio";

const LIA = { id: "p-lia", name: "Lia Pereira" };
const RUI = { id: "p-rui", name: "Rui Prado" };
const ANA = { id: "p-ana", name: "Ana Luz" };
const MIN = 60_000;
const DIA = 1440 * MIN;
const linha = (nome: string) => ({ slug: nome.toUpperCase(), nome, kind: "LINHA" });

export function mensagensDeEnsaio(agora: number): ServidorDasMensagens {
  const s = new ServidorDasMensagens(
    [
      { id: "cv-atelie", kind: "LINHA", nome: "Ateliê", linha: linha("Ateliê") },
      { id: "cv-loja", kind: "LINHA", nome: "Loja", linha: linha("Loja") },
      { id: "cv-caderno", kind: "PRODUTO", nome: "Caderno", linha: linha("Ateliê") },
      { id: "cv-vitrine", kind: "PRODUTO", nome: "Vitrine", linha: linha("Loja") },
      { id: "cv-ana", kind: "DIRETA", nome: "Ana Luz", online: true, iaLe: [{ id: ANA.id, name: ANA.name }] },
      { id: "cv-rui", kind: "DIRETA", nome: "Rui Prado", online: false },
      { id: "cv-sabado", kind: "GRUPO", nome: "Oficina de sábado" },
      { id: "cv-feira", kind: "GRUPO", nome: "Feira do ano passado", arquivada: true },
      { id: "cv-padaria", kind: "CLIENTE", nome: "Padaria Exemplo" },
    ],
    LIA,
    () => agora,
  );
  for (let i = 0; i < 70; i++) s.por("cv-atelie", [RUI, ANA, LIA][i % 3], ["O papel de gramatura maior chegou.", "Separei as amostras na mesa do fundo.", "Boa. Vejo depois do almoço."][i % 3], 3 * DIA - i * 30 * MIN);
  s.por("cv-atelie", null, "Uma peça nova entrou no catálogo: Etiqueta da peça B.", 200 * MIN);
  const mae = s.por("cv-atelie", RUI, "Quem abre a oficina no sábado?", 120 * MIN);
  s.por("cv-atelie", ANA, "Eu abro.", 110 * MIN, { parentId: mae.id });
  s.por("cv-atelie", RUI, "Fechado, levo o café.", 100 * MIN, { parentId: mae.id });
  s.por("cv-atelie", ANA, "Está tudo no guia: https://guia.exemplo.invalid/oficina/abrir?dia=sabado. Confere antes de sair de casa.", 50 * MIN, { editadaEm: new Date(agora - 49 * MIN).toISOString() });
  s.por("cv-atelie", RUI, "@[Lia Pereira](7f3c1c8e-0d3b-4a5e-9f00-000000000001) consegue levar a chave?", 12 * MIN, { mencionada: true, citacao: { id: mae.id, autor: RUI.name, texto: "Quem abre a oficina no sábado?", apagada: false } });
  s.por("cv-loja", ANA, "A vitrine nova ficou ótima.", 26 * 60 * MIN);
  s.por("cv-loja", RUI, "", 25 * 60 * MIN, { apagada: true, apagadaPor: { nome: RUI.name, em: new Date(agora).toISOString(), moderacao: false } });
  s.por("cv-loja", RUI, "Resumo da semana: 12 peças vendidas, 3 encomendas.", 24 * 60 * MIN, { kind: "IA", agentName: "Assistente da loja" });
  s.por("cv-vitrine", ANA, "Subi as fotos.", 300 * MIN, { anexos: [{ id: "an-1", nome: "fotos-da-vitrine.zip", mime: "application/zip", tamanho: 4_400_000, imagem: false, url: "https://arquivos.exemplo.invalid/fotos?assinatura=ensaio" }] });
  s.por("cv-ana", LIA, "Você viu a lista de tamanhos?", 90 * MIN);
  s.por("cv-ana", ANA, "Vi. Falta só o grande.", 20 * MIN);
  s.por("cv-ana", ANA, "Te mando antes das 16h.", 19 * MIN);
  s.por("cv-rui", RUI, "Obrigado!", 2 * DIA);
  s.por("cv-sabado", ANA, "Somos oito confirmados.", 5 * 60 * MIN);
  s.por("cv-feira", RUI, "Até o ano que vem.", 200 * DIA);
  s.por("cv-padaria", { id: "p-fora", name: "Padaria Exemplo" }, "Bom dia, o pedido sai hoje?", 40 * MIN);
  s.lidas = { "cv-loja": new Date(agora - 60 * MIN).toISOString(), "cv-rui": new Date(agora - DIA).toISOString(), "cv-atelie": new Date(agora - 60 * MIN).toISOString(), "cv-sabado": new Date(agora - 60 * MIN).toISOString(), "cv-feira": new Date(agora - DIA).toISOString() };
  return s;
}
