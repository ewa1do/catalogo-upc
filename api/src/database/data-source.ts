import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource, DataSourceOptions } from 'typeorm';

// El .env vive en la raíz del repositorio. Este archivo está en src/database (o dist/database una vez
// compilado), así que la raíz queda tres carpetas arriba en los dos casos, sin depender del directorio actual.
export const ENV_FILE_PATH = join(__dirname, '..', '..', '..', '.env');

// La CLI de migraciones no pasa por ConfigModule: cargamos el .env aquí. No pisa variables ya definidas.
if (existsSync(ENV_FILE_PATH)) {
  process.loadEnvFile(ENV_FILE_PATH);
}

// Con ts-node (CLI de migraciones) se cargan los .ts; con el código compilado, solo los .js
// (en dist/ también hay .d.ts, que no se pueden ejecutar).
const ext = __filename.endsWith('.ts') ? 'ts' : 'js';

export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  url: process.env.DATABASE_URL,
  synchronize: false,
  entities: [join(__dirname, '..', '**', `*.entity.${ext}`)],
  migrations: [join(__dirname, 'migrations', `*.${ext}`)],
};

export default new DataSource(dataSourceOptions);
