/** Monta o token do caso na hora do teste: o repositório não guarda nada com cara de token. */
export function token(payload: unknown): string {
  const b64 = (s: string) =>
    btoaSemDom(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${b64('{"alg":"none"}')}.${b64(JSON.stringify(payload))}.assinatura`;
}

function btoaSemDom(texto: string): string {
  // Os payloads dos casos são ASCII.
  const bytes = [...texto].map((c) => c.charCodeAt(0));
  const tabela = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let saida = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b = 0, c = 0] = bytes.slice(i, i + 3);
    const n = (a << 16) | (b << 8) | c;
    saida += tabela[(n >> 18) & 63] + tabela[(n >> 12) & 63];
    saida += i + 1 < bytes.length ? tabela[(n >> 6) & 63] : "=";
    saida += i + 2 < bytes.length ? tabela[n & 63] : "=";
  }
  return saida;
}
