import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hash } from 'bcryptjs';
import { DataSource, EntityManager } from 'typeorm';
import { UserRole } from '../users/user-role.enum';
import { EXPECTED_HEADER, parseCsv } from './parse-csv';
import {
  REJECTION_REASONS,
  RowResult,
  RowStatus,
  validateRows,
} from './row-validator';

export interface ImportSummary {
  filePath: string;
  sha256: string;
  rowsRead: number;
  byStatus: Record<RowStatus, number>;
  rejectionsByReason: [string, number][];
  warningsByReason: [string, number][];
  staging: { inserted: number; existing: number };
  catalog: { categories: number; subcategories: number };
  products: { inserted: number; existing: number; totalInDb: number };
  users: { email: string; role: UserRole }[];
}

@Injectable()
export class ImportService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  /**
   * Carga el CSV en una sola transacción: staging, catálogo, productos y usuarios semilla. Es idempotente: una recarga
   * no duplica nada ni pisa productos editados, y recrea los que se hayan borrado.
   * Si el archivo no existe o la cabecera no es la esperada, aborta sin escribir nada.
   */
  async importCsv(filePath: string): Promise<ImportSummary> {
    if (!existsSync(filePath)) {
      throw new Error(`No se encontró el archivo CSV: ${filePath}`);
    }
    const content = readFileSync(filePath);
    const sha256 = createHash('sha256').update(content).digest('hex');

    const { header, lines } = parseCsv(content.toString('utf8'));
    if (header.join(',') !== EXPECTED_HEADER.join(',')) {
      throw new Error(
        `La cabecera del CSV no es la esperada.\n  Esperada: ${EXPECTED_HEADER.join(',')}\n  Recibida: ${header.join(',')}`,
      );
    }

    const results = validateRows(lines);

    return this.dataSource.transaction(async (manager) => {
      // 1. Staging: todas las filas, también las omitidas y las rechazadas.
      let stagingInserted = 0;
      for (const [i, result] of results.entries()) {
        if (
          await this.insertStagingRow(manager, sha256, result, lines[i].rawLine)
        ) {
          stagingInserted++;
        }
      }

      // 2. Catálogo: solo a partir de filas cargadas.
      const products = results.flatMap((r) => (r.product ? [r.product] : []));
      const categories = new Set(products.map((p) => p.categoryCode));
      const subcategories = new Map(
        products.map((p) => [p.subCategoryCode, p.categoryCode]),
      );
      for (const code of categories) {
        await manager.query(
          `INSERT INTO categories (code) VALUES ($1) ON CONFLICT (code) DO NOTHING`,
          [code],
        );
      }
      for (const [code, categoryCode] of subcategories) {
        await manager.query(
          `INSERT INTO subcategories (code, category_code) VALUES ($1, $2)
           ON CONFLICT (code) DO NOTHING`,
          [code, categoryCode],
        );
      }

      // 3. Productos: DO NOTHING para no pisar lo que se haya editado desde la app.
      let productsInserted = 0;
      for (const p of products) {
        const inserted: unknown[] = await manager.query(
          `INSERT INTO products
             (upc_code, upc_description, subcategory_code, date_added, updated_date, added_by, modified_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (upc_code) DO NOTHING
           RETURNING id`,
          [
            p.upcCode,
            p.upcDescription,
            p.subCategoryCode,
            p.dateAdded,
            p.updatedDate,
            p.addedBy,
            p.modifiedBy,
          ],
        );
        productsInserted += inserted.length;
      }

      const [{ count }] = await manager.query<{ count: string }[]>(
        `SELECT count(*) AS count FROM products`,
      );

      // 4. Usuarios semilla, en la misma transacción.
      const users = await this.seedUsers(manager);

      return {
        filePath,
        sha256,
        rowsRead: results.length,
        byStatus: countByStatus(results),
        rejectionsByReason: countReasons(results, 'rejected', true),
        warningsByReason: countReasons(results, 'loaded_with_warnings', false),
        staging: {
          inserted: stagingInserted,
          existing: results.length - stagingInserted,
        },
        catalog: {
          categories: categories.size,
          subcategories: subcategories.size,
        },
        products: {
          inserted: productsInserted,
          existing: products.length - productsInserted,
          totalInDb: Number(count),
        },
        users,
      };
    });
  }

  /**
   * Crea o actualiza los usuarios admin y manager con las credenciales del .env. El upsert también
   * resetea el hash y el rol, así las credenciales del README siempre funcionan después de un seed.
   */
  async seedUsers(
    manager: EntityManager,
  ): Promise<{ email: string; role: UserRole }[]> {
    const users = [
      {
        email: this.config.getOrThrow<string>('SEED_ADMIN_EMAIL'),
        password: this.config.getOrThrow<string>('SEED_ADMIN_PASSWORD'),
        role: UserRole.Admin,
      },
      {
        email: this.config.getOrThrow<string>('SEED_MANAGER_EMAIL'),
        password: this.config.getOrThrow<string>('SEED_MANAGER_PASSWORD'),
        role: UserRole.Manager,
      },
    ];

    for (const user of users) {
      const passwordHash = await hash(user.password, 10);
      await manager.query(
        `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO UPDATE
           SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role`,
        [user.email, passwordHash, user.role],
      );
    }
    return users.map(({ email, role }) => ({ email, role }));
  }

  /** Inserta una fila de staging. Devuelve false si ya estaba registrada (mismo archivo y línea). */
  private async insertStagingRow(
    manager: EntityManager,
    sha256: string,
    result: RowResult,
    rawLine: string,
  ): Promise<boolean> {
    const column = (i: number): string | null => result.columns[i] ?? null;
    const inserted: unknown[] = await manager.query(
      `INSERT INTO csv_import_rows
         (file_sha256, line_number, source_id, upc_description, upc_code, category_code,
          subcategory_code, date_added, updated_date, added_by, modified_by, raw_line, status, reasons)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (file_sha256, line_number) DO NOTHING
       RETURNING id`,
      [
        sha256,
        result.lineNumber,
        column(0),
        column(1),
        column(2),
        column(3),
        column(4),
        column(5),
        column(6),
        column(7),
        column(8),
        rawLine,
        result.status,
        result.reasons,
      ],
    );
    return inserted.length > 0;
  }
}

function countByStatus(results: RowResult[]): Record<RowStatus, number> {
  const counts: Record<RowStatus, number> = {
    loaded: 0,
    loaded_with_warnings: 0,
    skipped: 0,
    rejected: 0,
  };
  for (const r of results) counts[r.status]++;
  return counts;
}

/** Cuenta los motivos de las filas con un estado, del más frecuente al menos frecuente. */
function countReasons(
  results: RowResult[],
  status: RowStatus,
  rejections: boolean,
): [string, number][] {
  const counts = new Map<string, number>();
  for (const r of results) {
    if (r.status !== status) continue;
    for (const reason of r.reasons) {
      if (REJECTION_REASONS.has(reason) !== rejections) continue;
      counts.set(reason, (counts.get(reason) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}
