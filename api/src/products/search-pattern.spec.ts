import { toSearchPattern } from './search-pattern';

describe('toSearchPattern', () => {
  it.each([
    ['quita las tildes y pasa a minúsculas', 'Maíz', '%maiz%'],
    ['quita las tildes de las mayúsculas', 'ÁCIDO ÚTIL', '%acido util%'],
    ['quita la diéresis', 'Pingüino', '%pinguino%'],
    ['no quita la ñ', 'Piña', '%piña%'],
    ['escapa % y _', '50%_x', '%50\\%\\_x%'],
    ['escapa la barra invertida', 'a\\b', '%a\\\\b%'],
    ['deja los dígitos del UPC tal cual', '0104', '%0104%'],
  ])('%s', (_case, q, expected) => {
    expect(toSearchPattern(q)).toBe(expected);
  });
});
