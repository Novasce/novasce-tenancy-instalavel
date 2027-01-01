import { describe, expect, it } from "vitest";
import esquemaJson from "../../../casos-de-prova/esquema.json";
import idsJson from "../../../casos-de-prova/ids.json";
import { CONTRATO_DO_PREFIXO, FAMILIA_DO_CONTRATO, carregar, faltam, validar, type Arquivo, type Esquema } from "../src/index";

const esquema = esquemaJson as Esquema;
const ids: string[] = idsJson.ids;

// Todos os JSON de casos-de-prova/, menos o esquema, a lista de ids e os arquivados, como texto.
const daPasta = import.meta.glob(
  [
    "../../../casos-de-prova/**/*.json",
    "!../../../casos-de-prova/esquema.json",
    "!../../../casos-de-prova/ids.json",
    "!../../../casos-de-prova/arquivados/**",
  ],
  { eager: true, query: "?raw", import: "default" },
) as Record<string, string>;
// Os arquivados, à parte: fora do conferidor, mas conferidos contra a lista.
const arquivados = import.meta.glob("../../../casos-de-prova/arquivados/**/*.json", { eager: true, import: "default" }) as Record<
  string,
  { id: string; familia: string }
>;
const arquivosDaPasta: Arquivo[] = Object.entries(daPasta).map(([caminho, texto]) => ({
  caminho: caminho.replace("../../../casos-de-prova/", ""),
  texto,
}));

function exemplo(mudar: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "CP-VLT-01",
    contrato: "vault",
    familia: "brain",
    regra: "Caminho e título da nota do dia",
    relogio: "2026-10-23T09:00:00-03:00",
    fuso: "America/Maceio",
    entrada: { dia: "2026-10-23" },
    esperado: { caminho: "Diário/2026-10-23.md" },
    mac: "passa",
    ...mudar,
  };
}

function arquivo(caso: Record<string, unknown>, caminho = `vault/${caso.id}.json`): Arquivo {
  return { caminho, texto: JSON.stringify(caso) };
}

describe("validar contra o esquema", () => {
  it("aceita o caso no formato", () => {
    expect(validar(exemplo(), esquema)).toEqual([]);
  });

  it("recusa campo que falta e campo a mais", () => {
    const { mac: _mac, ...semMac } = exemplo();
    expect(validar(semMac, esquema)).toEqual(["falta o campo mac"]);
    expect(validar(exemplo({ nota: "x" }), esquema)).toEqual(["campo que não existe no formato: nota"]);
  });

  it("recusa id, relógio, fuso e mac fora do padrão", () => {
    expect(validar(exemplo({ id: "CP-VLT-1" }), esquema)).toEqual(["id fora do padrão: CP-VLT-1"]);
    expect(validar(exemplo({ relogio: "2026-10-23T09:00:00" }), esquema)).toEqual([
      "relogio fora do padrão: 2026-10-23T09:00:00",
    ]);
    expect(validar(exemplo({ fuso: "-03:00" }), esquema)).toEqual(["fuso fora do padrão: -03:00"]);
    expect(validar(exemplo({ mac: "pendente" }), esquema)).toEqual(["mac fora do padrão: pendente"]);
    expect(validar(exemplo({ mac: "pendente: fim de linha" }), esquema)).toEqual([]);
  });

  it("recusa tipo errado e contrato desconhecido", () => {
    expect(validar(exemplo({ entrada: [] }), esquema)).toEqual(["entrada tem que ser object"]);
    expect(validar(exemplo({ regra: "" }), esquema)).toEqual(["regra vazia"]);
    expect(validar(exemplo({ contrato: "notas" }), esquema)).toEqual(["contrato desconhecido: notas"]);
    expect(validar([], esquema)).toEqual(["o caso tem que ser object"]);
  });
});

describe("carregar a pasta", () => {
  it("carrega e devolve os casos", () => {
    const { casos, erros } = carregar([arquivo(exemplo())], esquema, ids);
    expect(erros).toEqual([]);
    expect(casos.map((c) => c.id)).toEqual(["CP-VLT-01"]);
  });

  it("falha com o caso fora da pasta do contrato", () => {
    expect(carregar([arquivo(exemplo(), "espacos/CP-VLT-01.json")], esquema, ids).erros).toEqual([
      "espacos/CP-VLT-01.json: CP-VLT fica na pasta vault/, não em espacos/",
    ]);
  });

  it("falha com id repetido", () => {
    const { erros } = carregar(
      [arquivo(exemplo()), arquivo(exemplo(), "vault/copia/CP-VLT-01.json")],
      esquema,
      ids,
    );
    expect(erros).toEqual(["id repetido: CP-VLT-01 em vault/CP-VLT-01.json e vault/copia/CP-VLT-01.json"]);
  });

  it("falha com id que não está no ids.json", () => {
    const caso = exemplo({ id: "CP-VLT-99" });
    expect(carregar([arquivo(caso)], esquema, ids).erros).toEqual([
      "vault/CP-VLT-99.json: id fora do ids.json: CP-VLT-99",
    ]);
  });

  it("falha quando o nome do arquivo não é o id", () => {
    expect(carregar([arquivo(exemplo(), "vault/nota-do-dia.json")], esquema, ids).erros).toEqual([
      "vault/nota-do-dia.json: o arquivo tem que se chamar CP-VLT-01.json",
    ]);
  });

  it("falha quando o prefixo do id é de outro contrato", () => {
    expect(carregar([arquivo(exemplo({ contrato: "canvas" }))], esquema, ids).erros).toEqual([
      "vault/CP-VLT-01.json: CP-VLT é do contrato vault, não canvas",
    ]);
  });

  it("falha com JSON quebrado, sem virar caso", () => {
    const { casos, erros } = carregar([{ caminho: "vault/CP-VLT-01.json", texto: "{ \"id\": " }], esquema, ids);
    expect(casos).toEqual([]);
    expect(erros).toHaveLength(1);
    expect(erros[0]).toMatch(/^vault\/CP-VLT-01\.json: JSON quebrado/);
  });

  it("falha quando a família não é a do contrato", () => {
    expect(carregar([arquivo(exemplo({ familia: "api" }))], esquema, ids).erros).toEqual([
      "vault/CP-VLT-01.json: o contrato vault é da família brain, não api",
    ]);
  });

  it("família que o Mac lê não aceita mac fora, e a do instalável só aceita fora", () => {
    expect(carregar([arquivo(exemplo({ mac: "fora" }))], esquema, ids).erros).toEqual([
      "vault/CP-VLT-01.json: a família brain o Mac lê: mac é passa ou pendente, não fora",
    ]);
    const git = exemplo({ id: "CP-GIT-01", contrato: "git", familia: "instalavel", mac: "passa" });
    expect(carregar([arquivo(git, "git/CP-GIT-01.json")], esquema, ids).erros).toEqual([
      "git/CP-GIT-01.json: a família instalavel o Mac não lê: mac é fora",
    ]);
    expect(carregar([arquivo({ ...git, mac: "fora" }, "git/CP-GIT-01.json")], esquema, ids).erros).toEqual([]);
  });

  it("caso arquivado não passa pelo conferidor", () => {
    const dia = exemplo({ id: "CP-DIA-01", contrato: "dia", familia: "arquivado" });
    expect(carregar([arquivo(dia, "dia/CP-DIA-01.json")], esquema, ids).erros).toEqual([
      "dia/CP-DIA-01.json: caso arquivado fica em arquivados/, fora do conferidor",
      "dia/CP-DIA-01.json: id fora do ids.json: CP-DIA-01",
    ]);
  });

  it("diz quais ids faltam", () => {
    const { casos } = carregar([arquivo(exemplo())], esquema, ids);
    expect(faltam(casos, ["CP-VLT-01", "CP-VLT-02"])).toEqual(["CP-VLT-02"]);
  });
});

describe("a lista de ids", () => {
  it("tem os 141 ids (74 das tabelas 6.3 e 6.5 que não caducaram, 7 do onboarding, 4 telas do Codex, o atalho para fora do brain, 9 do Agora, 5 do Quadro, 6 da atualização, 2 das Novidades, 7 dos grupos, 8 das Mensagens, 5 do que a IA fez, 8 da fila do Para continuar e dos Envios, 2 de dentro da sessão e 3 de quem responde), sem repetição, cada um com contrato", () => {
    expect(ids).toHaveLength(141);
    expect(new Set(ids).size).toBe(141);
    const semContrato = ids.filter((id) => !(id.slice(0, 6) in CONTRATO_DO_PREFIXO));
    expect(semContrato).toEqual([]);
  });

  it("cada arquivo de arquivados/ leva a família arquivado e está na lista, e a lista bate com a pasta", () => {
    const daPasta = Object.values(arquivados);
    expect(daPasta.filter((c) => c.familia !== "arquivado").map((c) => c.id)).toEqual([]);
    expect(daPasta.map((c) => c.id).sort()).toEqual([...idsJson.arquivados].sort());
  });

  it("os arquivados saíram da lista e cada contrato tem família", () => {
    expect(idsJson.arquivados).toHaveLength(11);
    expect(ids.filter((id) => idsJson.arquivados.includes(id))).toEqual([]);
    const semFamilia = Object.values(CONTRATO_DO_PREFIXO).filter((c) => !(c in FAMILIA_DO_CONTRATO));
    expect(semFamilia).toEqual([]);
  });
});

describe("os casos de casos-de-prova/", () => {
  it("todos no formato, sem id repetido e sem id fora da lista", () => {
    const { erros } = carregar(arquivosDaPasta, esquema, ids);
    expect(erros).toEqual([]);
  });

  it("nenhum id do ids.json falta", () => {
    const { casos } = carregar(arquivosDaPasta, esquema, ids);
    expect(faltam(casos, ids)).toEqual([]);
  });
});
