// A versão que sobe e o latest.json, com a CLI do Tauri assinando de verdade e
// uma chave que nasce e morre no teste.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { latestJson, recusaDaAssinatura } from "./latest-json.mjs";
import { noMetainfo, noTauri, recusa } from "./versao.mjs";

const pasta = mkdtempSync(join(tmpdir(), "publicar-"));
after(() => rmSync(pasta, { recursive: true, force: true }));
const CLI = new URL("../../node_modules/@tauri-apps/cli/tauri.js", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const tauri = (...args) => execFileSync(process.execPath, [CLI, "signer", ...args], { stdio: "pipe", env: { ...process.env, TAURI_SIGNING_PRIVATE_KEY: undefined } });
const par = (nome) => {
  const onde = join(pasta, nome);
  tauri("generate", "--ci", "-p", "", "-w", onde);
  return { privada: onde, publica: readFileSync(`${onde}.pub`, "utf8") };
};
const assinar = (chave, arquivo, ...mais) => {
  tauri("sign", "-f", chave.privada, "-p", "", ...mais, arquivo);
  return readFileSync(`${arquivo}.sig`, "utf8");
};

test("a versão só sobe", () => {
  for (const [nova, publicada] of [["0.2.0", undefined], ["0.2.0", ""], ["0.10.0", "0.9.9"], ["1.0.0", "v0.99.99"]]) assert.equal(recusa(nova, publicada), null, `${nova} ${publicada}`);
  for (const [nova, publicada] of [["0.2.0", "0.2.0"], ["0.2.9", "0.10.0"], ["0.2", undefined], ["0.2.0-beta", undefined], ["01.2.0", undefined], [undefined, undefined], ["0.2.0", "quebrada"]]) assert.ok(recusa(nova, publicada), `${nova} ${publicada}`);
});

test("os dois arquivos do repositório recebem a versão", () => {
  const ler = (c) => readFileSync(new URL(`../../${c}`, import.meta.url), "utf8");
  assert.equal(JSON.parse(noTauri(ler("apps/tenancy/src-tauri/tauri.conf.json"), "9.8.7")).version, "9.8.7");
  assert.match(noMetainfo(ler("flatpak/com.novasce.Tenancy.metainfo.xml"), "9.8.7", "2026-12-30"), /<release version="9\.8\.7" date="2026-12-30" \/>/);
  assert.throws(() => noTauri("{}", "9.8.7"), /Não achei/);
});

test("só a assinatura da nossa chave, com a versão certa, vira latest.json", () => {
  const instalador = join(pasta, "Tenancy_0.3.0_x64-setup.exe");
  const dados = Buffer.from("instalador de mentira");
  writeFileSync(instalador, dados);
  const [nossa, outra] = [par("nossa"), par("outra")];
  const boa = assinar(nossa, instalador, "--app-version", "0.3.0");
  assert.equal(recusaDaAssinatura(dados, boa, nossa.publica, "0.3.0"), null);
  assert.match(recusaDaAssinatura(Buffer.from("instalador de mentirA"), boa, nossa.publica, "0.3.0"), /não confere/);
  assert.match(recusaDaAssinatura(dados, boa, outra.publica, "0.3.0"), /outra chave/);
  assert.match(recusaDaAssinatura(dados, boa, nossa.publica, "0.4.0"), /da versão 0\.3\.0, não da 0\.4\.0/);
  assert.match(recusaDaAssinatura(dados, boa, "", "0.3.0"), /TENANCY_ATUALIZAR_CHAVE/);
  assert.match(recusaDaAssinatura(dados, "lixo", nossa.publica, "0.3.0"), /\.sig/);
  const mudado = Buffer.from(Buffer.from(boa, "base64").toString("utf8").replace("version:0.3.0", "version:0.4.0")).toString("base64");
  assert.match(recusaDaAssinatura(dados, mudado, nossa.publica, "0.4.0"), /comentário/);
  assert.match(recusaDaAssinatura(dados, assinar(nossa, instalador), nossa.publica, "0.3.0"), /da versão nenhuma/);
  const j = latestJson("0.3.0", "https://exemplo.invalid/x.exe", `${boa}\n`, new Date("2026-12-30T12:00:00Z"));
  assert.deepEqual(j, { version: "0.3.0", notes: "", pub_date: "2026-12-30T12:00:00.000Z", platforms: { "windows-x86_64": { url: "https://exemplo.invalid/x.exe", signature: boa } } });
});
