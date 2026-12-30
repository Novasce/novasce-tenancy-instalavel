// Escreve o latest.json que o app no Windows lê, depois de conferir a assinatura
// do instalador com a chave PÚBLICA que vai dentro do app. Assinado com outra
// chave, ou sem a versão na assinatura, para aqui: publicado assim, todo app
// instalado recusaria a versão nova.
//   node scripts/publicar/latest-json.mjs <instalador.exe> <versão> <endereço do instalador> <saída>
//   A chave pública vem de TENANCY_ATUALIZAR_CHAVE.
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const base64 = (t) => Buffer.from(t.trim(), "base64");
/** Tauri guarda os arquivos do minisign inteiros em base64. */
const linhas = (t) => base64(t).toString("utf8").split(/\r?\n/);
/** O cabeçalho DER de uma chave Ed25519 crua. */
const DER = Buffer.from("302a300506032b6570032100", "hex");

/** Null quando a assinatura vale para estes dados e esta versão; senão, a frase do porquê. */
export function recusaDaAssinatura(dados, assinatura, chavePublica, versao) {
  const publica = base64(linhas(chavePublica)[1] ?? "");
  if (publica.length !== 42) return "A chave pública (TENANCY_ATUALIZAR_CHAVE) não é uma chave do atualizador do Tauri.";
  const [, daAssinatura = "", comentario = "", global = ""] = linhas(assinatura);
  const s = base64(daAssinatura);
  if (s.length !== 74) return "O arquivo .sig não é uma assinatura do atualizador do Tauri.";
  if (!s.subarray(2, 10).equals(publica.subarray(2, 10))) return "O instalador foi assinado com outra chave: o segredo do repositório não é o par da chave pública.";
  const chave = createPublicKey({ key: Buffer.concat([DER, publica.subarray(10)]), format: "der", type: "spki" });
  const resumo = s.subarray(0, 2).toString() === "ED" ? createHash("blake2b512").update(dados).digest() : dados;
  if (!verify(null, resumo, chave, s.subarray(10))) return "A assinatura não confere com o instalador.";
  const dito = comentario.replace(/^trusted comment: /, "");
  if (!verify(null, Buffer.concat([s.subarray(10), Buffer.from(dito)]), chave, base64(global))) return "O comentário da assinatura foi mudado.";
  const assinada = dito.split("\t").find((c) => c.startsWith("version:"))?.slice("version:".length);
  return assinada === versao ? null : `A assinatura é da versão ${assinada ?? "nenhuma"}, não da ${versao}.`;
}

export const latestJson = (versao, url, assinatura, quando) => ({ version: versao, notes: "", pub_date: quando.toISOString(), platforms: { "windows-x86_64": { url, signature: assinatura.trim() } } });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [instalador, versao, url, saida] = process.argv.slice(2);
  if (!saida) {
    console.error("Uso: latest-json.mjs <instalador.exe> <versão> <endereço do instalador> <saída>");
    process.exit(1);
  }
  const assinatura = readFileSync(`${instalador}.sig`, "utf8");
  const porque = recusaDaAssinatura(readFileSync(instalador), assinatura, process.env.TENANCY_ATUALIZAR_CHAVE ?? "", versao);
  if (porque) {
    console.error(porque);
    process.exit(1);
  }
  writeFileSync(saida, `${JSON.stringify(latestJson(versao, url, assinatura, new Date()), null, 2)}\n`);
  console.log(`latest.json da ${versao}, com a assinatura conferida.`);
}
