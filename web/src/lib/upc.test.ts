// Prueba del generador de UPC con el runner nativo de Node: npm test. No suma dependencias a web/.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { generateUpc, upcCheckDigit } from "./upc.ts";

describe("upcCheckDigit", () => {
  it("calcula el verificador de casos conocidos", () => {
    assert.equal(upcCheckDigit("03600029145"), 2); // UPC 036000291452
    assert.equal(upcCheckDigit("01043321819"), 4); // UPC 010433218194, el del Id 102 del CSV
  });
});

describe("generateUpc", () => {
  it("con un random fijo da un valor esperado", () => {
    // Diez veces el 5: 4 + 5555555555, y el verificador es 8.
    assert.equal(generateUpc(() => 0.5), "455555555558");
  });

  it("genera 12 dígitos que empiezan con 4 y con el verificador correcto", () => {
    for (let index = 0; index < 1000; index++) {
      const upc = generateUpc();
      assert.match(upc, /^4[0-9]{11}$/);
      assert.equal(Number(upc[11]), upcCheckDigit(upc.slice(0, 11)));
    }
  });
});
