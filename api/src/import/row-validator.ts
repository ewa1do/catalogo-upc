// Validación de las filas del CSV. Son funciones puras: no tocan la BD, así se prueban con Jest
// fila por fila contra las trampas documentadas en la SPEC 00.

export type RowStatus =
  'loaded' | 'loaded_with_warnings' | 'skipped' | 'rejected';

export interface ValidatedProduct {
  upcCode: string;
  upcDescription: string | null;
  categoryCode: string;
  subCategoryCode: string;
  dateAdded: Date;
  updatedDate: Date;
  addedBy: string;
  modifiedBy: string;
}

export interface RowResult {
  lineNumber: number;
  raw: string[]; // columnas tal como llegaron del parser
  columns: string[]; // las 9 columnas alineadas (con la reparación de 10 columnas), sin normalizar
  status: RowStatus;
  reasons: string[];
  product?: ValidatedProduct; // solo si status es loaded o loaded_with_warnings
}

// Motivos que rechazan la fila. Cualquier otro motivo es una advertencia.
export const REJECTION_REASONS = new Set<string>([
  'column_count_invalid',
  'upc_invalid_format',
  'category_missing',
  'subcategory_missing',
  'subcategory_category_mismatch',
  'date_added_invalid',
  'updated_date_invalid',
  'duplicate_upc',
]);

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/;

/**
 * Limpia un UPC: quita espacios y rellena con un cero los de 11 dígitos (Excel le quita el cero
 * a la izquierda). Devuelve `upc: null` si no queda en 12 dígitos.
 */
export function normalizeUpc(raw: string): {
  upc: string | null;
  reasons: string[];
} {
  const reasons: string[] = [];
  let upc = raw.trim();
  if (upc !== raw) reasons.push('upc_trimmed');

  if (/^\d{11}$/.test(upc)) {
    upc = '0' + upc;
    reasons.push('upc_padded');
  }

  if (!/^\d{12}$/.test(upc)) {
    reasons.push('upc_invalid_format');
    return { upc: null, reasons };
  }
  return { upc, reasons };
}

/** Dígito verificador UPC-A: posiciones impares x3 más las pares, y el total tiene que cerrar en 10. */
export function hasValidCheckDigit(upc: string): boolean {
  const digits = upc.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 11; i++) {
    sum += i % 2 === 0 ? digits[i] * 3 : digits[i];
  }
  return (10 - (sum % 10)) % 10 === digits[11];
}

/** Fecha ISO `YYYY-MM-DDTHH:mm:ssZ` que además exista (rechaza 2026-02-30). */
export function parseIsoDate(value: string): Date | null {
  const match = ISO_DATE.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const sameParts =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    date.getUTCHours() === hour &&
    date.getUTCMinutes() === minute &&
    date.getUTCSeconds() === second;
  return sameParts ? date : null;
}

function statusFor(reasons: string[]): RowStatus {
  if (reasons.some((reason) => REJECTION_REASONS.has(reason))) {
    return 'rejected';
  }
  return reasons.length > 0 ? 'loaded_with_warnings' : 'loaded';
}

/**
 * Valida una fila sola. No conoce el resto del archivo: los duplicados (`duplicate_row` y
 * `duplicate_upc`) los resuelve `validateRows`.
 */
export function validateRow(lineNumber: number, raw: string[]): RowResult {
  const reasons: string[] = [];
  let columns = raw;

  // Una coma sin comillas en la descripción parte la fila en 10 columnas: se unen la 2 y la 3.
  if (raw.length === 10) {
    const description = `${raw[1].trimEnd()}, ${raw[2].trimStart()}`;
    columns = [raw[0], description, ...raw.slice(3)];
    reasons.push('columns_repaired');
  } else if (raw.length !== 9) {
    // Sin 9 columnas no se sabe qué valor es cuál: no se valida nada más.
    return {
      lineNumber,
      raw,
      columns: raw,
      status: 'rejected',
      reasons: ['column_count_invalid'],
    };
  }

  const [
    ,
    description,
    rawUpc,
    rawCategory,
    rawSubcategory,
    rawDateAdded,
    rawUpdatedDate,
    addedBy,
    modifiedBy,
  ] = columns;

  const { upc, reasons: upcReasons } = normalizeUpc(rawUpc);
  reasons.push(...upcReasons);
  if (upc && !hasValidCheckDigit(upc)) reasons.push('upc_check_digit_invalid');

  const categoryCode = rawCategory.toUpperCase();
  const subCategoryCode = rawSubcategory.toUpperCase();
  if (categoryCode !== rawCategory || subCategoryCode !== rawSubcategory) {
    reasons.push('codes_uppercased');
  }
  if (categoryCode === '') reasons.push('category_missing');
  if (subCategoryCode === '') reasons.push('subcategory_missing');
  if (
    categoryCode !== '' &&
    subCategoryCode !== '' &&
    !subCategoryCode.startsWith(`${categoryCode}-`)
  ) {
    reasons.push('subcategory_category_mismatch');
  }

  const dateAdded = parseIsoDate(rawDateAdded);
  const updatedDate = parseIsoDate(rawUpdatedDate);
  if (!dateAdded) reasons.push('date_added_invalid');
  if (!updatedDate) reasons.push('updated_date_invalid');
  if (dateAdded && updatedDate && updatedDate < dateAdded) {
    reasons.push('updated_before_added');
  }

  if (description.trim() === '') reasons.push('description_empty');

  const status = statusFor(reasons);
  const result: RowResult = { lineNumber, raw, columns, status, reasons };
  if (status !== 'rejected' && upc && dateAdded && updatedDate) {
    result.product = {
      upcCode: upc,
      upcDescription: description.trim() === '' ? null : description,
      categoryCode,
      subCategoryCode,
      dateAdded,
      updatedDate,
      addedBy,
      modifiedBy,
    };
  }
  return result;
}

/**
 * Valida el archivo completo, en su orden. Además de `validateRow`:
 * - una fila idéntica a otra anterior se omite (`skipped`, `duplicate_row`);
 * - una fila válida cuyo UPC ya cargó una fila anterior se rechaza (`duplicate_upc`). Se evalúa al
 *   final y solo si la fila no tenía otro rechazo.
 */
export function validateRows(
  rows: { lineNumber: number; raw: string[] }[],
): RowResult[] {
  const seenRows = new Set<string>();
  const loadedUpcs = new Set<string>();

  return rows.map(({ lineNumber, raw }) => {
    const rowKey = JSON.stringify(raw);
    if (seenRows.has(rowKey)) {
      return {
        lineNumber,
        raw,
        columns: raw,
        status: 'skipped',
        reasons: ['duplicate_row'],
      };
    }
    seenRows.add(rowKey);

    const result = validateRow(lineNumber, raw);
    if (!result.product) return result;

    if (loadedUpcs.has(result.product.upcCode)) {
      const reasons = [...result.reasons, 'duplicate_upc'];
      return {
        lineNumber,
        raw,
        columns: result.columns,
        status: 'rejected',
        reasons,
      };
    }
    loadedUpcs.add(result.product.upcCode);
    return result;
  });
}
