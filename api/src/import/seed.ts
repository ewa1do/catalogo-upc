import { join, relative, resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { ImportService, ImportSummary } from './import.service';

// Punto de entrada de `npm run seed`. Este archivo está en src/import (o dist/import), así que la raíz
// del repositorio queda tres carpetas arriba: no depende del directorio desde el que se ejecute.
const REPO_ROOT = join(__dirname, '..', '..', '..');
const DEFAULT_CSV_PATH = join(REPO_ROOT, 'data', 'productos.csv');

async function main(): Promise<void> {
  const csvPath = process.env.CSV_PATH
    ? resolve(process.env.CSV_PATH)
    : DEFAULT_CSV_PATH;

  // Al crear el contexto, TypeORM aplica las migraciones pendientes (migrationsRun).
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const summary = await app.get(ImportService).importCsv(csvPath);
    console.log(formatSummary(summary));
  } finally {
    await app.close();
  }
}

function formatSummary(s: ImportSummary): string {
  const reasons = (list: [string, number][]) =>
    list.length > 0
      ? list.map(([reason, count]) => `${reason} ${count}`).join(' · ')
      : 'ninguno';

  return [
    `Carga inicial: ${relative(REPO_ROOT, s.filePath)} (sha256 ${s.sha256.slice(0, 8)}…)`,
    `Filas leídas ............... ${s.rowsRead}`,
    `  Cargadas ................. ${s.byStatus.loaded}`,
    `  Con advertencias ......... ${s.byStatus.loaded_with_warnings}`,
    `  Omitidas ................. ${s.byStatus.skipped}`,
    `  Rechazadas ............... ${s.byStatus.rejected}`,
    `Rechazos por motivo:     ${reasons(s.rejectionsByReason)}`,
    `Advertencias por motivo: ${reasons(s.warningsByReason)}`,
    `Staging ........ ${s.staging.inserted} filas nuevas, ${s.staging.existing} ya registradas`,
    `Catálogo ....... ${s.catalog.categories} categorías, ${s.catalog.subcategories} subcategorías`,
    `Productos ...... ${s.products.inserted} nuevos, ${s.products.existing} ya existían (total en BD: ${s.products.totalInDb})`,
    `Usuarios ....... ${s.users.map((u) => `${u.email} (${u.role})`).join(', ')}`,
  ].join('\n');
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(
      `Error en la carga inicial: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  },
);
