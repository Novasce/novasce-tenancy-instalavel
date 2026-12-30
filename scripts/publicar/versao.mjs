// Põe a versão nos dois arquivos que a dizem (o tauri.conf.json e o metainfo do
// Flatpak) e recusa a que não sobe: o app nunca desce, e uma versão igual ou menor
// no canal ninguém receberia.
//   node scripts/publicar/versao.mjs <versão nova> [a que está no canal]
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const RAIZ = new URL("../../", import.meta.url);
const TRES_NUMEROS = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** Null quando a versão serve; senão, a frase do porquê. */
export function recusa(nova, publicada) {
  const a = TRES_NUMEROS.exec(nova ?? "");
  if (!a) return `Versão inválida: "${nova ?? ""}". Use três números, como 0.2.0.`;
  if (!publicada) return null;
  const b = TRES_NUMEROS.exec(publicada.replace(/^v/, ""));
  if (!b) return `Não sei ler a versão que está no canal: "${publicada}".`;
  const i = [1, 2, 3].find((n) => a[n] !== b[n]);
  return i && Number(a[i]) > Number(b[i]) ? null : `A versão ${nova} não é maior que a do canal (${b[0]}). O app nunca desce de versão.`;
}

const trocar = (texto, de, para, onde) => {
  if (!de.test(texto)) throw new Error(`Não achei a versão em ${onde}.`);
  return texto.replace(de, para);
};
export const noTauri = (texto, versao) => trocar(texto, /"version": "[^"]*"/, `"version": "${versao}"`, "tauri.conf.json");
export const noMetainfo = (texto, versao, dia) => trocar(texto, /<release version="[^"]*" date="[^"]*" \/>/, `<release version="${versao}" date="${dia}" />`, "metainfo.xml");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [nova, publicada] = process.argv.slice(2);
  const porque = recusa(nova, publicada);
  if (porque) {
    console.error(porque);
    process.exit(1);
  }
  const mudar = (caminho, f) => {
    const onde = new URL(caminho, RAIZ);
    writeFileSync(onde, f(readFileSync(onde, "utf8")));
  };
  mudar("apps/tenancy/src-tauri/tauri.conf.json", (t) => noTauri(t, nova));
  mudar("flatpak/com.novasce.Tenancy.metainfo.xml", (t) => noMetainfo(t, nova, new Date().toISOString().slice(0, 10)));
  console.log(`Versão ${nova}${publicada ? `, depois da ${publicada}` : ", a primeira do canal"}.`);
}
