import { parse } from 'csv-parse/sync';

export const EXPECTED_HEADER = [
  'Id',
  'UpcDescription',
  'UpcCode',
  'CategoryCode',
  'SubCategoryCode',
  'DateAdded',
  'UpdatedDate',
  'AddedBy',
  'ModifiedBy',
];

export interface ParsedLine {
  lineNumber: number; // línea física del archivo: la cabecera es la 1
  raw: string[]; // columnas tal como las entrega el parser
  rawLine: string; // la línea original completa, sin el salto de línea
}

interface CsvParseRecord {
  record: string[];
  raw: string;
  info: { lines: number };
}

/**
 * Lee el CSV con un parser real (comillas, comas y comillas dobles dentro de campos), nunca con
 * split(','). `relax_column_count` deja pasar filas con 10 columnas para que el validador las decida.
 */
export function parseCsv(content: string): {
  header: string[];
  lines: ParsedLine[];
} {
  const records = parse(content, {
    bom: true,
    info: true,
    raw: true,
    relax_column_count: true,
    skip_empty_lines: true,
  }) as unknown as CsvParseRecord[];

  const [headerRecord, ...rows] = records;
  return {
    header: headerRecord ? headerRecord.record : [],
    lines: rows.map((r) => ({
      lineNumber: r.info.lines,
      raw: r.record,
      rawLine: r.raw.replace(/\r?\n$/, ''),
    })),
  };
}
