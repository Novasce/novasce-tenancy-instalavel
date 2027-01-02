// O que a pessoa digitou volta como texto, e nunca com o Enter que o enviaria.
import { expect, it } from "vitest";
import { textoDigitado } from "../src";

it.each([
  ["apague a pasta\r", "apague a pasta", true],
  ["\r\rum\rdois\r\r", "um\ndois", true],
  ["açúcar 🙂\u007fx", "açúcar x", true],
  ["um\u001b\rdois", "um\ndois", true],
  ["veja \u001b[200~linha 1\r\nlinha 2\r\u001b[201~\r", "veja linha 1\nlinha 2", true],
  // Seta, Tab, Shift+Tab, Ctrl+C e Esc não são texto: o que sobra pode não ser o que ela via.
  ["a\u001b[Db", "ab", false],
  ["a\u001bOAb", "ab", false],
  ["a\tb", "ab", false],
  ["\u001b[Z", "", false],
  ["a\u0003b", "ab", false],
  ["a\u001b", "a", false],
  ["\r", "", true],
])("%j", (teclas, texto, inteiro) => {
  expect(textoDigitado(teclas)).toEqual({ texto, inteiro });
});
