// Vocales con tilde que se quitan al buscar. Es la misma lista que el translate() de la consulta en
// ProductsService: lo que se quita de un lado se tiene que quitar del otro.
export const ACCENTED = 'ÁÉÍÓÚÜáéíóúü';
export const UNACCENTED = 'AEIOUUaeiouu';

// Patrón de LIKE para ?q= (SPEC 06): sin tildes, en minúsculas, con los comodines escapados y envuelto en %…%.
// La ñ no se quita: es otra letra en español, así que "pina" no encuentra "Piña".
export function toSearchPattern(q: string): string {
  const plain = [...q]
    .map((char) => {
      const index = ACCENTED.indexOf(char);
      return index === -1 ? char : UNACCENTED[index];
    })
    .join('')
    .toLowerCase();
  // En LIKE, % es "cualquier texto" y _ es "cualquier carácter". Escapados con \ (el escape por defecto de
  // PostgreSQL) se buscan literales: así ?q=% no devuelve todo el catálogo.
  const escaped = plain.replace(/[\\%_]/g, (char) => `\\${char}`);
  return `%${escaped}%`;
}
