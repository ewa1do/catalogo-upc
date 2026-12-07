// Generador de UPC-A para el alta de productos (SPEC 06). Sin dependencias: es una función pura.

// UPC-A: 11 dígitos + verificador. Las posiciones impares (1.ª, 3.ª, …, 11.ª) pesan 3 y las pares pesan 1.
// verificador = (10 - (3·impares + pares) mod 10) mod 10
export function upcCheckDigit(first11: string): number {
  let sum = 0;
  for (let index = 0; index < 11; index++) {
    const digit = Number(first11[index]);
    // index 0 es la 1.ª posición, que es impar.
    sum += index % 2 === 0 ? digit * 3 : digit;
  }
  return (10 - (sum % 10)) % 10;
}

// "4" + 10 dígitos al azar + verificador. GS1 reserva el prefijo 4 para uso interno de la tienda, así que un UPC
// generado no coincide con el de un producto real de un fabricante. Si por azar ya existe, la API responde 409.
// random es inyectable para las pruebas.
export function generateUpc(random: () => number = Math.random): string {
  let first11 = "4";
  for (let index = 0; index < 10; index++) {
    first11 += Math.floor(random() * 10);
  }
  return `${first11}${upcCheckDigit(first11)}`;
}
