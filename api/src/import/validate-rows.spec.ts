import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXPECTED_HEADER, parseCsv } from './parse-csv';
import { validateRows } from './row-validator';

const CSV_PATH = join(__dirname, '..', '..', '..', 'data', 'productos.csv');
const row = (line: string): string[] => line.split(',');

describe('validateRows', () => {
  it('Id 2: la segunda aparición idéntica se omite (skipped)', () => {
    const line =
      '2,Leche Entera 1L,778100434956,LAC,LAC-LEC,2026-01-19T13:52:50Z,2026-01-31T14:36:50Z,mrivera,kmartinez';
    const [first, second] = validateRows([
      { lineNumber: 3, raw: row(line) },
      { lineNumber: 17, raw: row(line) },
    ]);
    expect(first.status).toBe('loaded');
    expect(second.status).toBe('skipped');
    expect(second.reasons).toEqual(['duplicate_row']);
    expect(second.product).toBeUndefined();
  });

  it('Id 101: mismo UPC que el Id 9, se rechaza por UPC duplicado', () => {
    const [id9, id101] = validateRows([
      {
        lineNumber: 10,
        raw: row(
          '9,Jugo de Naranja 1L Pack 6,731135748917,BEB,BEB-JUG,2025-11-07T14:51:29Z,2026-02-10T20:23:29Z,mrivera,jlopez',
        ),
      },
      {
        lineNumber: 11,
        raw: row(
          '101,Jugo de Naranja Natural 1L,731135748917,BEB,BEB-JUG,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,jlopez,jlopez',
        ),
      },
    ]);
    expect(id9.status).toBe('loaded');
    expect(id101.status).toBe('rejected');
    expect(id101.reasons).toEqual(['duplicate_upc']);
    expect(id101.product).toBeUndefined();
  });

  it('Id 103: al rellenarlo a 12 dígitos coincide con el Id 102, se rechaza', () => {
    const [id102, id103] = validateRows([
      {
        lineNumber: 24,
        raw: row(
          '102,Agua Mineral 1.5L,010433218194,BEB,BEB-AGU,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,mrivera,mrivera',
        ),
      },
      {
        lineNumber: 32,
        raw: row(
          '103,Agua Mineral 1.5L Pack 6,10433218194,BEB,BEB-AGU,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,mrivera,mrivera',
        ),
      },
    ]);
    expect(id102.status).toBe('loaded');
    expect(id102.product?.upcCode).toBe('010433218194');
    expect(id103.status).toBe('rejected');
    expect(id103.reasons).toEqual(['upc_padded', 'duplicate_upc']);
  });

  it('duplicate_upc no se suma a una fila que ya estaba rechazada', () => {
    const [, other] = validateRows([
      {
        lineNumber: 2,
        raw: row(
          '1,A,778100434956,LAC,LAC-LEC,2026-01-19T13:52:50Z,2026-01-31T14:36:50Z,a,b',
        ),
      },
      {
        lineNumber: 3,
        raw: row(
          '2,B,778100434956,LAC,,2026-01-19T13:52:50Z,2026-01-31T14:36:50Z,a,b',
        ),
      },
    ]);
    expect(other.reasons).toEqual(['subcategory_missing']);
  });
});

describe('data/productos.csv completo', () => {
  const { header, lines } = parseCsv(readFileSync(CSV_PATH, 'utf8'));
  const results = validateRows(lines);
  const idsWith = (status: string) =>
    results.filter((r) => r.status === status).map((r) => r.raw[0]);

  it('tiene la cabecera esperada y 120 filas', () => {
    expect(header).toEqual(EXPECTED_HEADER);
    expect(lines).toHaveLength(120);
  });

  it('da 104 cargadas, 6 con advertencias, 1 omitida y 9 rechazadas', () => {
    expect(idsWith('loaded')).toHaveLength(104);
    expect(idsWith('loaded_with_warnings')).toEqual([
      '106',
      '107',
      '108',
      '111',
      '117',
      '118',
    ]);
    expect(idsWith('skipped')).toEqual(['2']);
    expect(idsWith('rejected').sort()).toEqual(
      ['101', '103', '104', '105', '112', '113', '114', '115', '116'].sort(),
    );
  });

  it('deja 110 productos con UPC únicos, 5 categorías y 17 subcategorías', () => {
    const products = results.flatMap((r) => (r.product ? [r.product] : []));
    expect(products).toHaveLength(110);
    expect(new Set(products.map((p) => p.upcCode)).size).toBe(110);
    expect(new Set(products.map((p) => p.categoryCode))).toEqual(
      new Set(['BEB', 'LAC', 'SNK', 'LIM', 'PAN']),
    );
    expect(new Set(products.map((p) => p.subCategoryCode)).size).toBe(17);
  });

  it('el Id 118 conserva la línea original y numera desde la cabecera', () => {
    const id118 = lines.find((l) => l.raw[0] === '118');
    expect(id118?.lineNumber).toBe(116);
    expect(id118?.rawLine).toBe(
      '118,Cereal Maíz Azucarado 500g, Pack 2,930103105183,SNK,SNK-GAL,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,jlopez,jlopez',
    );
  });
});
