import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

export type RowStatus =
  'loaded' | 'loaded_with_warnings' | 'skipped' | 'rejected';

// Staging: cada línea del CSV, tal como llegó, con el resultado de validarla.
// Las columnas del CSV son texto crudo a propósito: aquí no se pierde ninguna fila, ni las inválidas.
@Entity('csv_import_rows')
@Unique('UQ_csv_import_rows_file_line', ['fileSha256', 'lineNumber'])
@Check(
  'CHK_csv_import_rows_status',
  `"status" IN ('loaded', 'loaded_with_warnings', 'skipped', 'rejected')`,
)
export class CsvImportRow {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'file_sha256', type: 'char', length: 64 })
  fileSha256: string;

  // Línea física del archivo: la cabecera es la 1.
  @Column({ name: 'line_number', type: 'integer' })
  lineNumber: number;

  // El "Id" del CSV no es llave (el 50 se repite con productos distintos).
  @Column({ name: 'source_id', type: 'text', nullable: true })
  sourceId: string | null;

  @Column({ name: 'upc_description', type: 'text', nullable: true })
  upcDescription: string | null;

  @Column({ name: 'upc_code', type: 'text', nullable: true })
  upcCode: string | null;

  @Column({ name: 'category_code', type: 'text', nullable: true })
  categoryCode: string | null;

  @Column({ name: 'subcategory_code', type: 'text', nullable: true })
  subcategoryCode: string | null;

  @Column({ name: 'date_added', type: 'text', nullable: true })
  dateAdded: string | null;

  @Column({ name: 'updated_date', type: 'text', nullable: true })
  updatedDate: string | null;

  @Column({ name: 'added_by', type: 'text', nullable: true })
  addedBy: string | null;

  @Column({ name: 'modified_by', type: 'text', nullable: true })
  modifiedBy: string | null;

  @Column({ name: 'raw_line', type: 'text' })
  rawLine: string;

  @Column({ type: 'varchar', length: 32 })
  status: RowStatus;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  reasons: string[];

  @CreateDateColumn({ name: 'imported_at', type: 'timestamptz' })
  importedAt: Date;
}
