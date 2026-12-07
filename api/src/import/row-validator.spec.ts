import {
  hasValidCheckDigit,
  normalizeUpc,
  parseIsoDate,
  validateRow,
} from './row-validator';

// Filas reales del data/productos.csv, ya separadas en columnas como las entrega csv-parse.
// Cada caso lleva el Id del CSV para cruzarlo con la tabla de trampas de la SPEC 00.
const row = (line: string): string[] => line.split(',');

describe('normalizeUpc', () => {
  it('deja igual un UPC de 12 dígitos', () => {
    expect(normalizeUpc('778100434956')).toEqual({
      upc: '778100434956',
      reasons: [],
    });
  });

  it('rellena con un cero un UPC de 11 dígitos (Excel le quitó el cero)', () => {
    expect(normalizeUpc('10433218194')).toEqual({
      upc: '010433218194',
      reasons: ['upc_padded'],
    });
  });

  it('no rellena UPC más cortos: no se inventan dígitos', () => {
    expect(normalizeUpc('1043321819').upc).toBeNull();
  });
});

describe('hasValidCheckDigit', () => {
  it('acepta un UPC-A válido y rechaza uno con el último dígito cambiado', () => {
    expect(hasValidCheckDigit('778100434956')).toBe(true);
    expect(hasValidCheckDigit('778100434957')).toBe(false);
  });
});

describe('parseIsoDate', () => {
  it('lee una fecha ISO con Z', () => {
    expect(parseIsoDate('2026-03-10T15:20:00Z')?.toISOString()).toBe(
      '2026-03-10T15:20:00.000Z',
    );
  });

  it('rechaza fechas vacías, sin zona o con milisegundos', () => {
    expect(parseIsoDate('')).toBeNull();
    expect(parseIsoDate('2026-03-10T15:20:00')).toBeNull();
    expect(parseIsoDate('2026-03-10T15:20:00.000Z')).toBeNull();
  });
});

describe('validateRow', () => {
  it('Id 1: fila limpia, se carga sin motivos', () => {
    const result = validateRow(
      2,
      row(
        '1,Bebida Energizante Sin Azúcar 473ml Pack 6,795106933306,BEB,BEB-ENE,2025-11-26T17:03:38Z,2025-11-30T17:03:38Z,dhernandez,kmartinez',
      ),
    );
    expect(result.status).toBe('loaded');
    expect(result.reasons).toEqual([]);
    expect(result.product).toEqual({
      upcCode: '795106933306',
      upcDescription: 'Bebida Energizante Sin Azúcar 473ml Pack 6',
      categoryCode: 'BEB',
      subCategoryCode: 'BEB-ENE',
      dateAdded: new Date('2025-11-26T17:03:38Z'),
      updatedDate: new Date('2025-11-30T17:03:38Z'),
      addedBy: 'dhernandez',
      modifiedBy: 'kmartinez',
    });
  });

  it('Id 104: UPC en notación científica, se rechaza', () => {
    const result = validateRow(
      39,
      row(
        '104,Queso Crema 200g,4.24E+11,LAC,LAC-QUE,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,kmartinez,kmartinez',
      ),
    );
    expect(result.status).toBe('rejected');
    expect(result.reasons).toEqual(['upc_invalid_format']);
    expect(result.product).toBeUndefined();
  });

  it('Id 105: UPC con una letra O, se rechaza', () => {
    const result = validateRow(
      45,
      row(
        '105,Detergente Líquido 3L,32871O122691,LIM,LIM-DET,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,acastro,acastro',
      ),
    );
    expect(result.status).toBe('rejected');
    expect(result.reasons).toEqual(['upc_invalid_format']);
  });

  it('Id 106: dígito verificador inválido, se carga con advertencia', () => {
    const result = validateRow(
      49,
      row(
        '106,Yogur Griego Natural 150g,600133890832,LAC,LAC-YOG,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,dhernandez,dhernandez',
      ),
    );
    expect(result.status).toBe('loaded_with_warnings');
    expect(result.reasons).toEqual(['upc_check_digit_invalid']);
    expect(result.product?.upcCode).toBe('600133890832');
  });

  it('Id 107: UPC con espacios, se recorta', () => {
    const result = validateRow(
      54,
      row(
        '107,Pan Integral 600g, 863794026546 ,PAN,PAN-MOL,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,jlopez,jlopez',
      ),
    );
    expect(result.status).toBe('loaded_with_warnings');
    expect(result.reasons).toEqual(['upc_trimmed']);
    expect(result.product?.upcCode).toBe('863794026546');
  });

  it('Id 108: códigos en minúsculas, se pasan a mayúsculas', () => {
    const result = validateRow(
      62,
      row(
        '108,Yogur Bebible Fresa 1L,235116155942,lac,lac-yog,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,kmartinez,kmartinez',
      ),
    );
    expect(result.status).toBe('loaded_with_warnings');
    expect(result.reasons).toEqual(['codes_uppercased']);
    expect(result.product?.categoryCode).toBe('LAC');
    expect(result.product?.subCategoryCode).toBe('LAC-YOG');
  });

  it('Id 111: descripción vacía, se carga con advertencia y descripción NULL', () => {
    const result = validateRow(
      76,
      row(
        '111,,276483503059,SNK,SNK-NUE,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,jlopez,jlopez',
      ),
    );
    expect(result.status).toBe('loaded_with_warnings');
    expect(result.reasons).toEqual(['description_empty']);
    expect(result.product?.upcDescription).toBeNull();
  });

  it('Id 112: subcategoría de otra categoría, se rechaza', () => {
    const result = validateRow(
      81,
      row(
        '112,Leche Deslactosada 1L,166978480180,BEB,LAC-LEC,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,dhernandez,dhernandez',
      ),
    );
    expect(result.status).toBe('rejected');
    expect(result.reasons).toEqual(['subcategory_category_mismatch']);
  });

  it('Id 113: categoría vacía, se rechaza', () => {
    const result = validateRow(
      86,
      row(
        '113,Toallas de Cocina 2 Rollos,451462704829,,LIM-PAP,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,acastro,acastro',
      ),
    );
    expect(result.status).toBe('rejected');
    expect(result.reasons).toEqual(['category_missing']);
  });

  it('Id 114: subcategoría vacía, se rechaza', () => {
    const result = validateRow(
      91,
      row(
        '114,Nachos Queso 200g,814893252886,SNK,,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,mrivera,mrivera',
      ),
    );
    expect(result.status).toBe('rejected');
    expect(result.reasons).toEqual(['subcategory_missing']);
  });

  it('Id 115: fecha inexistente (30 de febrero), se rechaza', () => {
    const result = validateRow(
      101,
      row(
        '115,Pan Dulce Concha 4u,911718227828,PAN,PAN-DUL,2026-02-30T10:00:00Z,2026-04-02T18:45:00Z,kmartinez,kmartinez',
      ),
    );
    expect(result.status).toBe('rejected');
    expect(result.reasons).toEqual(['date_added_invalid']);
  });

  it('Id 116: fecha no ISO y sin zona horaria, se rechaza', () => {
    const result = validateRow(
      106,
      row(
        '116,Croissant Mantequilla 2u,489638346573,PAN,PAN-DUL,15/03/2026 10:00,2026-04-02T18:45:00Z,kmartinez,kmartinez',
      ),
    );
    expect(result.status).toBe('rejected');
    expect(result.reasons).toEqual(['date_added_invalid']);
  });

  it('Id 117: UpdatedDate anterior a DateAdded, se carga con advertencia', () => {
    const result = validateRow(
      111,
      row(
        '117,Bebida Energizante Mango 250ml,871331509834,BEB,BEB-ENE,2026-06-20T10:00:00Z,2026-01-05T09:00:00Z,dhernandez,acastro',
      ),
    );
    expect(result.status).toBe('loaded_with_warnings');
    expect(result.reasons).toEqual(['updated_before_added']);
  });

  it('Id 118: coma sin comillas (10 columnas), se reparan la 2 y la 3', () => {
    const raw = row(
      '118,Cereal Maíz Azucarado 500g, Pack 2,930103105183,SNK,SNK-GAL,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,jlopez,jlopez',
    );
    expect(raw).toHaveLength(10);
    const result = validateRow(116, raw);
    expect(result.status).toBe('loaded_with_warnings');
    expect(result.reasons).toEqual(['columns_repaired']);
    expect(result.columns).toHaveLength(9);
    expect(result.product?.upcDescription).toBe(
      'Cereal Maíz Azucarado 500g, Pack 2',
    );
    expect(result.product?.upcCode).toBe('930103105183');
  });

  it('una fila con 8 u 11 columnas se rechaza sin validar nada más', () => {
    expect(validateRow(2, ['1', 'a', 'b']).reasons).toEqual([
      'column_count_invalid',
    ]);
    expect(validateRow(2, new Array<string>(11).fill('x')).status).toBe(
      'rejected',
    );
  });

  it('una fila rechazada acumula todos sus motivos y sus advertencias', () => {
    const result = validateRow(2, [
      '999',
      '',
      ' 4.24E+11 ',
      '',
      '',
      'mañana',
      '',
      'x',
      'y',
    ]);
    expect(result.status).toBe('rejected');
    expect(result.reasons).toEqual([
      'upc_trimmed',
      'upc_invalid_format',
      'category_missing',
      'subcategory_missing',
      'date_added_invalid',
      'updated_date_invalid',
      'description_empty',
    ]);
  });
});
